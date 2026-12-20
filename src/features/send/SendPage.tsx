// Quick send (docs/protocol/v2/chat.md §8.4): text and files between the
// devices signed in to one account, like a file transfer assistant.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { Copy, Download, File, Paperclip, Send, Trash2 } from 'lucide-react'
import AppShell from '~/components/AppShell'
import { AppTop } from '~/components/AppTop'
import { ConfirmModal } from '~/components/ui'
import { NodeCheckPending } from '~/components/NodeCheckPending'
import { buildLoginHref, useRequireNode } from '~/lib/accessRedirect'
import { getApiErrorMessage } from '~/lib/apiError'
import { fileApi } from '~/lib/fileApi'
import { formatBytes } from '~/lib/format'
import { useI18n, type MessageKey } from '~/lib/i18n'
import { saveFileToLocal } from '~/lib/saveLocalFile'
import { useAppStore } from '~/stores/useAppStore'
import { useUserStore } from '~/stores/userStore'
import {
  api,
  getApiErrorPayload,
  getApiRequestHeaders,
} from '~server/src/utils/api'

type QuickSendItem = {
  id: string
  type: 'text' | 'file'
  text?: string
  cid?: string
  fileName?: string
  size?: number
  from: { platform: string }
  sentAt: number
  mine: boolean
  localAvailable?: boolean
  receiving?: boolean
}

type QuickSendPage = { items: QuickSendItem[]; nextBefore: string | null }

const POLL_MS = 3000

function formatTime(sentAt: number) {
  const date = new Date(sentAt)
  return new Date().toDateString() === date.toDateString()
    ? date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleString([], {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
}

function isOlder(item: QuickSendItem, than: QuickSendItem) {
  return (
    item.sentAt < than.sentAt ||
    (item.sentAt === than.sentAt && item.id < than.id)
  )
}

function SendTimeline() {
  const { t } = useI18n()
  const addToast = useAppStore(s => s.addToast)
  const [items, setItems] = useState<QuickSendItem[]>([])
  const [nextBefore, setNextBefore] = useState<string | null>(null)
  const [syncRequired, setSyncRequired] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState('')
  const [deleting, setDeleting] = useState<QuickSendItem | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const stickToEnd = useRef(true)

  const fail = useCallback(
    async (error: unknown) => {
      const payload = await getApiErrorPayload(error)
      if (payload?.code === 'ACCOUNT_SYNC_REQUIRED') {
        setSyncRequired(true)
        return
      }
      addToast(await getApiErrorMessage(error, t('send.error')), 'error')
    },
    [addToast, t]
  )

  // Reloads the newest page; earlier pages the user opened stay loaded.
  const refresh = useCallback(async () => {
    const page = await api.get('api/send').json<QuickSendPage>()
    setSyncRequired(false)
    setItems(current => {
      // The newest page holds everything: take it as is, so items deleted
      // on any device go away. Otherwise keep the earlier pages loaded.
      const oldest = page.items[0]
      const kept =
        oldest && page.nextBefore
          ? current.filter(item => isOlder(item, oldest))
          : []
      if (kept.length === 0) setNextBefore(page.nextBefore)
      return [...kept, ...page.items]
    })
  }, [])

  useEffect(() => {
    let stopped = false
    const tick = () => {
      refresh().catch(error => {
        if (!stopped) void fail(error)
      })
    }
    tick()
    const timer = window.setInterval(tick, POLL_MS)
    return () => {
      stopped = true
      window.clearInterval(timer)
    }
  }, [refresh, fail])

  useEffect(() => {
    if (stickToEnd.current && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight
    }
  }, [items])

  const run = async (key: string, action: () => Promise<void>) => {
    setBusy(key)
    stickToEnd.current = true
    try {
      await action()
      await refresh()
    } catch (error) {
      await fail(error)
    } finally {
      setBusy('')
    }
  }

  const loadEarlier = async () => {
    if (!nextBefore) return
    setBusy('earlier')
    stickToEnd.current = false
    try {
      const page = await api
        .get('api/send', { searchParams: { before: nextBefore } })
        .json<QuickSendPage>()
      setItems(current => [...page.items, ...current])
      setNextBefore(page.nextBefore)
    } catch (error) {
      await fail(error)
    } finally {
      setBusy('')
    }
  }

  const sendText = () => {
    if (!text.trim() || busy) return
    void run('text', async () => {
      await api.post('api/send', { json: { text } })
      setText('')
    })
  }

  const sendFile = (file: File) =>
    run('file', async () => {
      const published = await fileApi.publishFile(file, undefined, {
        renameOnConflict: true,
      })
      await api.post('api/send', { json: { cid: published.cid } })
    })

  const receive = (item: QuickSendItem) =>
    run(`receive:${item.id}`, async () => {
      await fileApi.downloadFileInBackground(
        `most://${item.cid}?filename=${encodeURIComponent(item.fileName || '')}`,
        undefined,
        { renameOnConflict: true }
      )
    })

  const save = async (item: QuickSendItem) => {
    try {
      await saveFileToLocal({
        cid: item.cid || '',
        fileName: item.fileName || '',
        getFileDownloadUrl: fileApi.getFileDownloadUrl,
        getRequestHeaders: getApiRequestHeaders,
        loadFailedMessage: t('app.toast.getFileFailed'),
      })
    } catch (error) {
      if ((error as Error)?.name !== 'AbortError') await fail(error)
    }
  }

  const copy = async (item: QuickSendItem) => {
    await navigator.clipboard.writeText(item.text || '')
    addToast(t('send.copied'), 'success')
  }

  if (syncRequired) {
    return <p className="send-hint">{t('send.syncRequired')}</p>
  }

  return (
    <div className="send-timeline">
      <p className="send-hint">{t('send.subtitle')}</p>
      <div
        className="send-list"
        ref={listRef}
        onScroll={event => {
          // Follow new items only while the user is at the bottom; reading
          // older items is not interrupted by the poll.
          const list = event.currentTarget
          stickToEnd.current =
            list.scrollHeight - list.scrollTop - list.clientHeight < 48
        }}
      >
        {nextBefore ? (
          <button
            className="btn btn-ghost btn-sm send-earlier"
            disabled={busy === 'earlier'}
            onClick={loadEarlier}
          >
            {t('send.loadEarlier')}
          </button>
        ) : null}
        {items.length === 0 ? (
          <p className="send-hint">{t('send.empty')}</p>
        ) : null}
        {items.map(item => (
          <div
            key={item.id}
            className={`send-item ${item.mine ? 'is-mine' : ''}`}
          >
            <span className="send-meta">
              {item.mine
                ? t('send.thisDevice')
                : t(`send.from.${item.from.platform}` as MessageKey)}
              {' · '}
              {formatTime(item.sentAt)}
            </span>
            <div className="send-bubble">
              {item.type === 'text' ? (
                <p className="send-text">{item.text}</p>
              ) : (
                <div className="send-file">
                  <File size={22} />
                  <div className="send-file-body">
                    <span className="send-file-name">{item.fileName}</span>
                    <span className="send-meta">{formatBytes(item.size)}</span>
                  </div>
                  {item.localAvailable ? (
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => void save(item)}
                    >
                      <Download size={16} />
                      {t('send.save')}
                    </button>
                  ) : (
                    <button
                      className="btn btn-secondary btn-sm"
                      disabled={item.receiving || busy === `receive:${item.id}`}
                      onClick={() => void receive(item)}
                    >
                      {item.receiving ? t('send.receiving') : t('send.receive')}
                    </button>
                  )}
                </div>
              )}
            </div>
            <div className="send-actions">
              {item.type === 'text' ? (
                <button
                  className="btn btn-icon btn-sm"
                  aria-label={t('send.copy')}
                  title={t('send.copy')}
                  onClick={() => void copy(item)}
                >
                  <Copy size={14} />
                </button>
              ) : null}
              <button
                className="btn btn-icon btn-sm"
                aria-label={t('send.delete')}
                title={t('send.delete')}
                onClick={() => setDeleting(item)}
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="send-composer">
        <input
          ref={fileInputRef}
          className="send-file-input"
          type="file"
          onChange={event => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) void sendFile(file)
          }}
        />
        <button
          className="btn btn-icon"
          aria-label={t('send.attach')}
          title={t('send.attach')}
          disabled={Boolean(busy)}
          onClick={() => fileInputRef.current?.click()}
        >
          <Paperclip size={18} />
        </button>
        <textarea
          className="input send-input"
          maxLength={4000}
          rows={1}
          placeholder={t('send.placeholder')}
          value={text}
          onChange={event => setText(event.target.value)}
          onKeyDown={event => {
            if (
              event.key === 'Enter' &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault()
              sendText()
            }
          }}
        />
        <button
          className="btn btn-primary"
          disabled={Boolean(busy) || !text.trim()}
          onClick={sendText}
        >
          <Send size={16} />
          {t('send.send')}
        </button>
      </div>

      {deleting ? (
        <ConfirmModal
          danger
          title={t('send.delete')}
          message={t('send.deleteConfirm')}
          confirmText={t('send.delete')}
          onClose={() => setDeleting(null)}
          onConfirm={() => {
            const item = deleting
            setDeleting(null)
            void run(`delete:${item.id}`, async () => {
              await api.delete(`api/send/${item.id}`)
              setItems(current => current.filter(entry => entry.id !== item.id))
            })
          }}
        />
      ) : null}
    </div>
  )
}

function SendPageContent() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const userIdentity = useUserStore(s => s.identity)

  return (
    <AppShell
      sidebar={({ closeSidebar }) => <AppTop onNavigate={closeSidebar} />}
      headerTitle={<h2 className="header-title">{t('send.title')}</h2>}
    >
      <div className="send-page">
        <div className="send-container">
          {userIdentity ? (
            <SendTimeline key={userIdentity.address} />
          ) : (
            <div className="send-signed-out">
              <p className="send-hint">{t('send.signedOut')}</p>
              <button
                className="btn btn-primary"
                onClick={() => void navigate({ href: buildLoginHref() })}
              >
                {t('send.login')}
              </button>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  )
}

export default function SendPage() {
  const node = useRequireNode()
  if (node === 'checking') return <NodeCheckPending />
  return node === 'ready' ? <SendPageContent /> : null
}
