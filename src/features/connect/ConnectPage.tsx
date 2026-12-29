import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import {
  ArrowRight,
  Download,
  History,
  Laptop,
  Server,
  Share2,
  Unplug,
  UserRound,
  X,
} from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { CopyButton } from '~/components/CopyButton'
import { MarketingHeader } from '~/components/MarketingHeader'
import { MarketingLayout } from '~/components/MarketingLayout'
import { NodePasswordForm } from '~/components/NodePasswordForm'
import { ModalOverlay } from '~/components/ui'
import { useI18n, type MessageKey } from '~/lib/i18n'
import { safeRedirect } from '~/lib/accessRedirect'
import {
  buildNodeInviteLink,
  nodeInviteBase,
  parseNodeInviteHash,
  type NodeInviteLink,
} from '~/lib/nodeInviteLink'
import { useAppStore } from '~/stores/useAppStore'
import { useUserStore } from '~/stores/userStore'
import {
  checkBackendConnectionTarget,
  clearBackendConnection,
  configureBackend,
  detectSameOriginNode,
  disconnectBackendConnection,
  fetchNodeVersion,
  getBackendConnectionCandidates,
  getBackendUrlExport,
  getNodeHistoryExport,
  getRemoteInviteExport,
  getRemoteUrlExport,
  needsNodePassword,
} from '~server/src/utils/api'

interface RecentNode {
  url: string
  invite: string
}

type FormError = { field: 'url' | 'invite' | null; key: MessageKey }

function normalizeNodeUrl(value: string) {
  return value.trim().replace(/\/+$/, '')
}

function formatNodeHost(value: string) {
  try {
    return new URL(value).host
  } catch {
    return value
  }
}

function getConnectError(result: {
  code?: string
  status?: number
  reason?: string
}): FormError {
  if (result.code === 'INVALID_INVITE') {
    return { field: 'invite', key: 'remote.error.invite' }
  }
  if (result.status === 429) return { field: null, key: 'remote.error.busy' }
  if (result.code === 'TIMEOUT') {
    return { field: null, key: 'remote.error.timeout' }
  }
  if (result.reason === 'http')
    return { field: 'url', key: 'remote.error.http' }
  if (result.reason === 'ws') return { field: 'url', key: 'remote.error.ws' }
  return { field: null, key: 'remote.error.failed' }
}

/**
 * The node's release next to its name. Nodes from before the version field
 * show as v0.0.0. Shows nothing while loading or when the node does not
 * answer.
 */
function NodeVersion({ url, invite }: { url: string; invite: string }) {
  const [info, setInfo] = useState<{ version: string | null } | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    setInfo(null)
    void fetchNodeVersion({ url, invite, signal: controller.signal }).then(
      result => {
        if (!controller.signal.aborted && result.reachable) setInfo(result)
      }
    )
    return () => controller.abort()
  }, [url, invite])
  if (!info) return null
  return (
    <span className="connect-node-version" translate="no">
      v{info.version ?? '0.0.0'}
    </span>
  )
}

export default function ConnectPage() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const { redirect } = useSearch({ from: '/connect/' })
  const hasBackend = useAppStore(s => s.hasBackend)
  const checkBackend = useAppStore(s => s.checkBackend)
  const addToast = useAppStore(s => s.addToast)

  const connectedUrl =
    hasBackend === true ? normalizeNodeUrl(getBackendUrlExport()) : ''
  // Only a chosen remote node can be shared; a local node is reachable only
  // from this device. Disconnecting a remote node falls back to the local
  // node; disconnecting a local node stays disconnected until the user picks
  // a node again.
  const remoteUrl = normalizeNodeUrl(getRemoteUrlExport())
  const canShare = Boolean(remoteUrl) && remoteUrl === connectedUrl
  const [urlInput, setUrlInput] = useState('')
  const [inviteInput, setInviteInput] = useState(getRemoteInviteExport())
  const [recentNodes, setRecentNodes] = useState<RecentNode[]>(() =>
    getNodeHistoryExport()
  )
  const [localNodeHost, setLocalNodeHost] = useState('')
  const [localNodeLocked, setLocalNodeLocked] = useState(false)
  const [connectingUrl, setConnectingUrl] = useState('')
  const [error, setError] = useState<FormError | null>(null)
  const [shareOpen, setShareOpen] = useState(false)
  const [shareNoticeOpen, setShareNoticeOpen] = useState(false)
  const inviteLinkHandled = useRef(false)
  const signedIn = useUserStore(s => Boolean(s.identity))
  // An invite link to a node this browser has not used: wait for the user to
  // confirm, so a crafted link cannot move them (and their account sync) to
  // a node of someone else's choosing.
  const [pendingInvite, setPendingInvite] = useState<{
    node: string
    invite: string
    to?: string
  } | null>(null)
  const isConnecting = Boolean(connectingUrl)

  // A shared invite link (#node=…&invite=…&to=…): take the values out of the
  // address bar first, so they are not kept in history or copied on.
  const [inviteLink, setInviteLink] = useState<NodeInviteLink | null>(null)
  const inviteLinkRead = useRef(false)
  useEffect(() => {
    if (inviteLinkRead.current) return
    inviteLinkRead.current = true
    const link = parseNodeInviteHash(window.location.hash)
    if (!link) return
    const { pathname, search } = window.location
    window.history.replaceState(window.history.state, '', pathname + search)
    setInviteLink(link)
  }, [])

  // Once the current connection is known: someone already on a node who opens
  // a link to a page (such as a channel shared with its node) keeps their own
  // node and goes straight there. Otherwise connect and open the page.
  useEffect(() => {
    if (inviteLinkHandled.current || !inviteLink || hasBackend === null) return
    inviteLinkHandled.current = true
    const link = inviteLink
    if (hasBackend === true && link.to !== '/') {
      void navigate({ href: link.to, replace: true })
      return
    }
    const known = getNodeHistoryExport().some(
      node => normalizeNodeUrl(node.url) === normalizeNodeUrl(link.node)
    )
    if (known) void connect(link.node, link.invite, link.to)
    else setPendingInvite(link)
    // Runs once, for the link the page was opened with.
  }, [hasBackend, inviteLink])

  // A web page served by a node itself: offer that node in one click.
  useEffect(() => {
    if (hasBackend !== false) return
    const controller = new AbortController()
    void (async () => {
      const locked = await needsNodePassword(
        window.location.origin,
        controller.signal
      )
      if (!locked && !(await detectSameOriginNode(controller.signal))) return
      if (controller.signal.aborted) return
      setLocalNodeLocked(locked)
      setLocalNodeHost(window.location.host)
      if (locked) setUrlInput(current => current || window.location.origin)
    })()
    return () => controller.abort()
  }, [hasBackend])

  function goBack() {
    void navigate({ href: safeRedirect(redirect), replace: true })
  }

  async function connect(url: string, invite: string, next?: string) {
    const nextUrl = normalizeNodeUrl(url)
    const nextInvite = invite.trim()
    setError(null)

    if (getBackendConnectionCandidates(nextUrl).length === 0) {
      setError({ field: 'url', key: 'remote.error.invalidUrl' })
      return
    }
    setConnectingUrl(nextUrl)
    try {
      const result = await checkBackendConnectionTarget({
        url: nextUrl,
        invite: nextInvite,
      })
      if (!result.ok) {
        setUrlInput(nextUrl)
        setInviteInput(nextInvite)
        setError(getConnectError(result))
        return
      }
      configureBackend({ url: result.url, invite: nextInvite })
      setRecentNodes(getNodeHistoryExport())
      setUrlInput('')
      useAppStore.setState({ hasBackend: true, activeBackendUrl: result.url })
      addToast(t('remote.connected'), 'success')
      if (next) void navigate({ href: safeRedirect(next), replace: true })
      else if (redirect) goBack()
    } catch {
      setError({ field: null, key: 'remote.connectFailed' })
    } finally {
      setConnectingUrl('')
    }
  }

  async function disconnect() {
    setShareOpen(false)
    if (canShare) {
      clearBackendConnection()
    } else {
      disconnectBackendConnection()
    }
    setInviteInput('')
    setError(null)
    await checkBackend()
    setRecentNodes(getNodeHistoryExport())
    addToast(t(canShare ? 'remote.cleared' : 'connect.disconnected'), 'success')
  }

  const shareLink = canShare
    ? buildNodeInviteLink({
        base: nodeInviteBase(window.location.origin, connectedUrl),
        node: connectedUrl,
        invite: getRemoteInviteExport(),
        to: redirect ? safeRedirect(redirect) : undefined,
      })
    : ''

  const otherNodes = recentNodes.filter(
    node => normalizeNodeUrl(node.url) !== connectedUrl
  )

  return (
    <MarketingLayout header={<MarketingHeader />}>
      <div className="connect-page">
        <header className="connect-hero">
          <h1>{t('connectModal.title')}</h1>
          <p>{t('connect.hero.desc')}</p>
          {hasBackend === true && redirect && (
            <div className="connect-continue-row">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={goBack}
              >
                {t('connect.status.continue')}
                <ArrowRight size={14} />
              </button>
            </div>
          )}
        </header>

        <div className="connect-layout">
          <div className="connect-main">
            <section
              className={`connect-status ui-glass-surface ${hasBackend === true ? 'connected' : hasBackend === false ? 'disconnected' : 'checking'}`}
              aria-live="polite"
            >
              {hasBackend === true ? (
                <>
                  <div className="connect-status-info">
                    <span className="status-dot connected" />
                    <div>
                      <span className="connect-status-label">
                        {t('connect.status.connected')}
                      </span>
                      <strong translate="no">
                        {formatNodeHost(connectedUrl)}
                      </strong>
                      <NodeVersion
                        url={connectedUrl}
                        invite={canShare ? getRemoteInviteExport() : ''}
                      />
                    </div>
                  </div>
                  <div className="connect-status-actions">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => {
                        if (canShare) {
                          setShareOpen(open => !open)
                        } else {
                          setShareOpen(false)
                          setShareNoticeOpen(true)
                        }
                      }}
                      aria-expanded={canShare && shareOpen}
                    >
                      <Share2 size={16} />
                      {t('connect.share.action')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => void disconnect()}
                      disabled={isConnecting}
                    >
                      <Unplug size={16} />
                      {t('remote.disconnect')}
                    </button>
                  </div>
                </>
              ) : (
                <div className="connect-status-info">
                  <span
                    className={`status-dot ${hasBackend === false ? 'disconnected' : 'checking'}`}
                  />
                  <div>
                    <strong>
                      {hasBackend === false
                        ? t('connect.status.disconnected')
                        : t('connect.checking')}
                    </strong>
                    {redirect && (
                      <span className="connect-status-label">
                        {t('connect.status.redirectNote')}
                      </span>
                    )}
                  </div>
                </div>
              )}
            </section>

            {shareOpen && canShare && shareLink && (
              <section className="connect-share ui-glass-surface">
                <div className="connect-share-copy">
                  <h2 className="connect-section-title">
                    {t('connect.share.title')}
                  </h2>
                  <p className="connect-field-hint">
                    {t('connect.share.desc')}
                  </p>
                  <div className="connect-share-link">
                    <input
                      className="input input-compact"
                      value={shareLink}
                      readOnly
                      onFocus={event => event.target.select()}
                      aria-label={t('connect.share.title')}
                      translate="no"
                    />
                    <CopyButton
                      text={shareLink}
                      label={t('connect.share.copy')}
                      className="btn btn-primary btn-sm"
                    />
                  </div>
                  <p className="connect-field-hint">
                    {t('connect.share.warning')}
                  </p>
                </div>
                <div className="qr-wrap connect-share-qr">
                  <QRCodeSVG value={shareLink} size={160} />
                </div>
              </section>
            )}

            {pendingInvite && (
              <ModalOverlay
                onClose={() => {
                  setUrlInput(pendingInvite.node)
                  setInviteInput(pendingInvite.invite)
                  setPendingInvite(null)
                }}
              >
                <div className="confirm-modal">
                  <div className="modal-header">
                    <h3>{t('connect.invite.confirmTitle')}</h3>
                  </div>
                  <p>
                    <strong translate="no">
                      {formatNodeHost(pendingInvite.node)}
                    </strong>
                  </p>
                  <p>{t('connect.invite.confirmDesc')}</p>
                  {signedIn && <p>{t('connect.invite.confirmSync')}</p>}
                  <div className="modal-actions">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => {
                        setUrlInput(pendingInvite.node)
                        setInviteInput(pendingInvite.invite)
                        setPendingInvite(null)
                      }}
                    >
                      {t('common.cancel')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => {
                        const link = pendingInvite
                        setPendingInvite(null)
                        void connect(link.node, link.invite, link.to)
                      }}
                    >
                      {t('connect.invite.confirm')}
                    </button>
                  </div>
                </div>
              </ModalOverlay>
            )}

            {shareNoticeOpen && (
              <ModalOverlay onClose={() => setShareNoticeOpen(false)}>
                <div className="confirm-modal">
                  <div className="modal-header">
                    <h3>{t('connect.share.unavailableTitle')}</h3>
                    <button
                      type="button"
                      className="btn btn-icon"
                      onClick={() => setShareNoticeOpen(false)}
                      aria-label={t('common.close')}
                      title={t('common.close')}
                    >
                      <X size={18} />
                    </button>
                  </div>
                  <p>{t('connect.share.localDisabled')}</p>
                  <div className="modal-actions">
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => setShareNoticeOpen(false)}
                    >
                      {t('connect.share.gotIt')}
                    </button>
                  </div>
                </div>
              </ModalOverlay>
            )}

            {localNodeLocked && hasBackend === false && (
              <NodePasswordForm
                url={window.location.origin}
                onSignedIn={invite => connect(window.location.origin, invite)}
              />
            )}

            {localNodeHost && !localNodeLocked && hasBackend === false && (
              <section className="connect-local ui-glass-surface">
                <Laptop size={20} className="connect-local-icon" />
                <div className="connect-local-copy">
                  <h2>{t('connect.local.title')}</h2>
                  <p translate="no">{localNodeHost}</p>
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => void connect(localNodeHost, '')}
                  disabled={isConnecting}
                >
                  {connectingUrl === normalizeNodeUrl(localNodeHost)
                    ? t('remote.connecting')
                    : t('connect.local.action')}
                </button>
              </section>
            )}

            <form
              className="connect-form ui-glass-surface"
              onSubmit={event => {
                event.preventDefault()
                // Retrying the node of an invite link that failed to connect
                // still opens the page the link points to.
                const linkNext =
                  inviteLink &&
                  inviteLink.to !== '/' &&
                  normalizeNodeUrl(inviteLink.node) ===
                    normalizeNodeUrl(urlInput)
                    ? inviteLink.to
                    : undefined
                void connect(urlInput, inviteInput, linkNext)
              }}
              noValidate
            >
              <h2 className="connect-section-title">
                {hasBackend === true
                  ? t('connect.form.switchTitle')
                  : t('connect.form.title')}
              </h2>
              <label className="connect-field">
                <span className="connect-field-label">
                  {t('connect.form.url.label')}
                </span>
                <input
                  className="input input-compact"
                  placeholder="node.example.com"
                  value={urlInput}
                  onChange={event => setUrlInput(event.target.value)}
                  aria-invalid={error?.field === 'url' || undefined}
                  autoComplete="url"
                  inputMode="url"
                  spellCheck={false}
                />
                <span className="connect-field-hint">
                  {t('connect.form.url.hint')}
                </span>
              </label>
              <label className="connect-field">
                <span className="connect-field-label">
                  {t('connect.form.invite.label')}
                </span>
                <input
                  className="input input-compact"
                  value={inviteInput}
                  onChange={event => setInviteInput(event.target.value)}
                  aria-invalid={error?.field === 'invite' || undefined}
                  autoComplete="off"
                  spellCheck={false}
                />
                <span className="connect-field-hint">
                  {t('connect.form.invite.hint')}
                </span>
              </label>
              {error && (
                <p className="connect-form-error" role="alert">
                  {t(error.key)}
                </p>
              )}
              <button
                type="submit"
                className="btn btn-primary btn-full"
                disabled={isConnecting || !urlInput.trim()}
              >
                <Server size={16} />
                {connectingUrl && connectingUrl === normalizeNodeUrl(urlInput)
                  ? t('remote.connecting')
                  : t('connect.form.submit')}
              </button>
            </form>

            {otherNodes.length > 0 && (
              <section className="connect-recent">
                <h2 className="connect-section-title">
                  <History size={14} />
                  {t('connect.recent.title')}
                </h2>
                <ul className="connect-recent-list">
                  {otherNodes.map(node => {
                    const url = normalizeNodeUrl(node.url)
                    return (
                      <li key={node.url} className="connect-recent-item">
                        <span className="connect-recent-node">
                          <span className="connect-recent-host" translate="no">
                            {formatNodeHost(node.url)}
                          </span>
                          <NodeVersion url={node.url} invite={node.invite} />
                        </span>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => void connect(node.url, node.invite)}
                          disabled={isConnecting}
                          title={t('remote.history.switchTo', {
                            url: node.url,
                          })}
                        >
                          {connectingUrl === url
                            ? t('remote.connecting')
                            : t('connect.recent.connect')}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </section>
            )}
          </div>

          <aside className="connect-guide" aria-labelledby="connect-guide">
            <h2 id="connect-guide" className="connect-section-title">
              {t('connect.guide.title')}
            </h2>
            <p className="connect-guide-desc">{t('connect.guide.desc')}</p>
            <ol className="connect-guide-list">
              <li className="connect-guide-item ui-glass-surface ui-glass-surface-subtle">
                <UserRound size={18} className="connect-guide-icon" />
                <div>
                  <h3>{t('connect.guide.friend.title')}</h3>
                  <p>{t('connect.guide.friend.desc')}</p>
                </div>
              </li>
              <li className="connect-guide-item ui-glass-surface ui-glass-surface-subtle">
                <Download size={18} className="connect-guide-icon" />
                <div>
                  <h3>{t('connect.guide.client.title')}</h3>
                  <p>{t('connect.guide.client.desc')}</p>
                  <Link to="/download/" className="connect-guide-link">
                    {t('connect.guide.client.action')}
                    <ArrowRight size={14} />
                  </Link>
                </div>
              </li>
              <li className="connect-guide-item ui-glass-surface ui-glass-surface-subtle">
                <Server size={18} className="connect-guide-icon" />
                <div>
                  <h3>{t('connect.guide.selfHost.title')}</h3>
                  <p>{t('connect.guide.selfHost.desc')}</p>
                  <Link
                    to="/download/"
                    hash="node-deployments"
                    className="connect-guide-link"
                  >
                    {t('connect.guide.selfHost.action')}
                    <ArrowRight size={14} />
                  </Link>
                </div>
              </li>
            </ol>
          </aside>
        </div>
      </div>
    </MarketingLayout>
  )
}
