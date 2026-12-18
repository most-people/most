import { useCallback, useEffect, useRef, useState } from 'react'
import { LoaderCircle, LogOut, Send, SkipForward } from 'lucide-react'
import AppShell from '~/components/AppShell'
import { AppTop } from '~/components/AppTop'
import { NodeCheckPending } from '~/components/NodeCheckPending'
import { useRequireLogin, useRequireNode } from '~/lib/accessRedirect'
import { getApiErrorMessage } from '~/lib/apiError'
import { useI18n } from '~/lib/i18n'
import { api } from '~server/src/utils/api'

type StrangersStatus = 'idle' | 'searching' | 'matched' | 'ended'

type StrangerMessage = {
  from: 'me' | 'stranger'
  seq: number
  text: string
  at: number
}

type StrangersState = {
  status: StrangersStatus
  endReason: 'left' | 'disconnected' | null
  lobbyPeers: number
  messages: StrangerMessage[]
}

type StrangersResponse = { strangers: StrangersState }

const POLL_MS = 1000
const CONFIRM_KEY = 'mostbox.strangers.confirmed'
const MAX_TEXT_LENGTH = 1000

function readConfirmed() {
  try {
    return localStorage.getItem(CONFIRM_KEY) === '1'
  } catch {
    return false
  }
}

function StrangersChatPanel() {
  const { t } = useI18n()
  const [state, setState] = useState<StrangersState | null>(null)
  const [confirmed, setConfirmed] = useState(readConfirmed)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const listRef = useRef<HTMLOListElement>(null)

  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setTimeout>
    const poll = async () => {
      try {
        const result = await api.get('api/strangers').json<StrangersResponse>()
        if (!cancelled) {
          setState(result.strangers)
          setError('')
        }
      } catch (pollError) {
        if (!cancelled) {
          setError(
            await getApiErrorMessage(pollError, t('strangers.error.load'))
          )
        }
      }
      if (!cancelled) timer = setTimeout(poll, POLL_MS)
    }
    void poll()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [t])

  const messageCount = state?.messages.length ?? 0
  useEffect(() => {
    const list = listRef.current
    if (list) list.scrollTop = list.scrollHeight
  }, [messageCount])

  const act = useCallback(
    async (path: 'start' | 'next' | 'leave') => {
      setBusy(true)
      try {
        const result = await api
          .post(`api/strangers/${path}`)
          .json<StrangersResponse>()
        setState(result.strangers)
        setError('')
      } catch (actionError) {
        setError(
          await getApiErrorMessage(actionError, t('strangers.error.action'))
        )
      } finally {
        setBusy(false)
      }
    },
    [t]
  )

  const send = async () => {
    const text = draft.trim()
    if (!text) return
    setBusy(true)
    try {
      await api.post('api/strangers/messages', { json: { text } })
      setDraft('')
      const result = await api.get('api/strangers').json<StrangersResponse>()
      setState(result.strangers)
      setError('')
    } catch (sendError) {
      setError(await getApiErrorMessage(sendError, t('strangers.error.action')))
    } finally {
      setBusy(false)
    }
  }

  const start = () => {
    try {
      localStorage.setItem(CONFIRM_KEY, '1')
    } catch {}
    void act('start')
  }

  const status = state?.status ?? 'idle'

  if (status === 'idle') {
    return (
      <section className="strangers-intro">
        <p className="strangers-subtitle">{t('strangers.subtitle')}</p>
        <p className="strangers-notice">
          {t('strangers.notice.age')} {t('strangers.notice.ip')}
        </p>
        <label className="strangers-confirm">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={event => setConfirmed(event.target.checked)}
          />
          <span>{t('strangers.confirm')}</span>
        </label>
        <button
          className="btn btn-primary"
          disabled={!confirmed || busy || !state}
          onClick={start}
        >
          {t('strangers.start')}
        </button>
        {error && <p className="strangers-error">{error}</p>}
      </section>
    )
  }

  let statusText = t('strangers.status.matched')
  if (status === 'searching') statusText = t('strangers.status.searching')
  if (status === 'ended') {
    statusText =
      state?.endReason === 'left'
        ? t('strangers.status.left')
        : t('strangers.status.disconnected')
  }

  return (
    <section className="strangers-chat">
      <div className="strangers-status">
        {status === 'searching' && (
          <LoaderCircle size={16} className="strangers-spin" />
        )}
        <span>{statusText}</span>
        {status === 'searching' && (state?.lobbyPeers ?? 0) > 0 && (
          <span className="strangers-lobby">
            {t('strangers.status.lobby', { count: state?.lobbyPeers ?? 0 })}
          </span>
        )}
      </div>

      <ol className="strangers-messages" ref={listRef}>
        {state?.messages.map(message => (
          <li
            key={`${message.from}-${message.seq}`}
            className={`strangers-message strangers-message-${message.from}`}
          >
            <span className="strangers-author">
              {message.from === 'me'
                ? t('strangers.me')
                : t('strangers.stranger')}
            </span>
            <span className="strangers-text">{message.text}</span>
          </li>
        ))}
      </ol>

      <form
        className="strangers-compose"
        onSubmit={event => {
          event.preventDefault()
          void send()
        }}
      >
        <input
          className="input"
          value={draft}
          maxLength={MAX_TEXT_LENGTH}
          placeholder={t('strangers.placeholder')}
          disabled={status !== 'matched'}
          onChange={event => setDraft(event.target.value)}
        />
        <button
          type="submit"
          className="btn btn-primary"
          disabled={status !== 'matched' || busy || !draft.trim()}
          aria-label={t('strangers.send')}
        >
          <Send size={16} />
        </button>
      </form>

      <div className="strangers-actions">
        <button
          className="btn"
          disabled={busy}
          onClick={() => void act('next')}
        >
          <SkipForward size={16} />
          <span>{t('strangers.next')}</span>
        </button>
        <button
          className="btn"
          disabled={busy}
          onClick={() => void act('leave')}
        >
          <LogOut size={16} />
          <span>{t('strangers.leave')}</span>
        </button>
      </div>
      {error && <p className="strangers-error">{error}</p>}
    </section>
  )
}

function StrangersPageContent() {
  const { t } = useI18n()
  return (
    <AppShell
      sidebar={({ closeSidebar }) => <AppTop onNavigate={closeSidebar} />}
      headerTitle={<h2 className="header-title">{t('strangers.title')}</h2>}
    >
      <div className="strangers-page">
        <div className="strangers-container">
          <StrangersChatPanel />
        </div>
      </div>
    </AppShell>
  )
}

export default function StrangersPage() {
  const node = useRequireNode()
  const signedIn = useRequireLogin(node === 'ready')
  if (node === 'checking') return <NodeCheckPending />
  return node === 'ready' && signedIn ? <StrangersPageContent /> : null
}
