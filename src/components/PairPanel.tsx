import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ClipboardPaste,
  Copy,
  Download,
  Link2,
  LoaderCircle,
  Radio,
  Send,
  Unlink,
  X,
} from 'lucide-react'
import { SegmentedControl } from '~/components/ui'
import { fileApi } from '~/lib/fileApi'
import { formatBytes } from '~/lib/format'
import { useI18n, type MessageKey } from '~/lib/i18n'
import { api, getApiErrorPayload } from '~server/src/utils/api'
import { getApiErrorMessage } from '~/lib/apiError'

type PairRole = 'host' | 'join'
type PairSessionStatus =
  'waiting' | 'success' | 'expired' | 'failed' | 'cancelled'

type PairSession = {
  id: string
  role: PairRole
  code: string
  status: PairSessionStatus
  expiresAt: string
  remotePublicKey: string | null
  errorCode: string | null
}

type PairedDevice = { publicKey: string; pairedAt: number; online: boolean }

type PairOffer = {
  id: string
  from: string
  link: string
  cid: string
  fileName: string
  size: number
  receivedAt: number
}

type PairingState = {
  localPublicKey: string
  session: PairSession | null
  devices: PairedDevice[]
  offers: PairOffer[]
}

const POLL_MS = 1500

/** Short device label from its public key, e.g. 3F2A-91C0. */
function deviceLabel(publicKey: string) {
  const head = publicKey.slice(0, 8).toUpperCase()
  return head ? `${head.slice(0, 4)}-${head.slice(4)}` : '-'
}

function sessionStatusKey(session: PairSession): MessageKey {
  if (session.status === 'waiting') {
    return session.role === 'host'
      ? 'pair.status.waiting'
      : 'pair.status.joining'
  }
  return `pair.status.${session.status}` as MessageKey
}

export type PairView = 'pair' | 'devices'

interface PairPanelProps {
  view: PairView
}

export function PairPanel({ view }: PairPanelProps) {
  const { t } = useI18n()
  const [state, setState] = useState<PairingState | null>(null)
  const [role, setRole] = useState<PairRole>('host')
  const [code, setCode] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  // Pairing state is one per node: only the computer running it (loopback)
  // may start, cancel or remove a pairing. Invited and LAN visitors see why.
  const [localOnly, setLocalOnly] = useState(false)
  const [now, setNow] = useState(Date.now())
  const fileInputs = useRef(new Map<string, HTMLInputElement>())

  const refresh = useCallback(async () => {
    const result = await api.get('api/pair').json<{ pairing: PairingState }>()
    setState(result.pairing)
  }, [])

  useEffect(() => {
    let cancelled = false
    api
      .get('api/admin/access')
      .json<{ mode: 'loopback' | 'lan' | 'remote' }>()
      .then(access => {
        if (!cancelled) setLocalOnly(access.mode !== 'loopback')
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setTimeout>
    const poll = async () => {
      try {
        await refresh()
        if (!cancelled) setError('')
      } catch (pollError) {
        if (!cancelled) {
          setError(await getApiErrorMessage(pollError, t('pair.error.load')))
        }
      }
      if (!cancelled) timer = setTimeout(poll, POLL_MS)
    }
    void poll()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [refresh, t])

  const session = state?.session || null
  const waiting = session?.status === 'waiting'

  useEffect(() => {
    if (!waiting) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [waiting])

  const roleOptions = useMemo(
    () => [
      { value: 'host' as const, label: t('pair.host'), disabled: waiting },
      { value: 'join' as const, label: t('pair.join'), disabled: waiting },
    ],
    [t, waiting]
  )

  const run = async (key: string, action: () => Promise<void>) => {
    setBusy(key)
    setError('')
    setNotice('')
    try {
      await action()
      await refresh()
    } catch (actionError) {
      const { code } = await getApiErrorPayload(actionError)
      setError(
        code === 'ADMIN_LOOPBACK_REQUIRED'
          ? t('pair.error.localOnly')
          : await getApiErrorMessage(actionError, t('pair.error.action'))
      )
    } finally {
      setBusy('')
    }
  }

  const start = (nextRole: PairRole) =>
    run('session', async () => {
      await api.post('api/pair/session', {
        json:
          nextRole === 'join' ? { role: nextRole, code } : { role: nextRole },
      })
    })

  const cancel = () =>
    run('session', async () => {
      await api.delete('api/pair/session')
    })

  const ping = (device: PairedDevice) =>
    run(`ping:${device.publicKey}`, async () => {
      const result = await api
        .post(`api/pair/devices/${device.publicKey}/ping`)
        .json<{ rttMs: number }>()
      setNotice(t('pair.pingResult', { ms: result.rttMs }))
    })

  const sendFile = (device: PairedDevice, file: File) =>
    run(`send:${device.publicKey}`, async () => {
      const published = await fileApi.publishFile(file)
      await api.post(`api/pair/devices/${device.publicKey}/offers`, {
        json: { link: published.link, size: file.size },
      })
      setNotice(t('pair.sent', { name: published.fileName }))
    })

  const unpair = (device: PairedDevice) => {
    if (
      !window.confirm(
        t('pair.unpairConfirm', { device: deviceLabel(device.publicKey) })
      )
    ) {
      return
    }
    void run(`unpair:${device.publicKey}`, async () => {
      await api.delete(`api/pair/devices/${device.publicKey}`)
    })
  }

  const accept = (offer: PairOffer) =>
    run(`offer:${offer.id}`, async () => {
      await fileApi.downloadFileInBackground(offer.link)
      await api.delete(`api/pair/offers/${offer.id}`)
      setNotice(t('pair.accepted', { name: offer.fileName }))
    })

  const decline = (offer: PairOffer) =>
    run(`offer:${offer.id}`, async () => {
      await api.delete(`api/pair/offers/${offer.id}`)
    })

  const pasteCode = async () => {
    const value = await navigator.clipboard.readText()
    setCode(value.replace(/\D/g, '').slice(0, 6))
  }

  const remainingSeconds = session
    ? Math.max(
        0,
        Math.ceil((new Date(session.expiresAt).getTime() - now) / 1000)
      )
    : 0

  return (
    <section className="pair-workspace">
      {state && state.offers.length > 0 ? (
        <div className="pair-section pair-offers">
          <h2>{t('pair.offers')}</h2>
          <ul className="pair-list">
            {state.offers.map(offer => (
              <li key={offer.id} className="pair-row">
                <div className="pair-row-main">
                  <strong>{offer.fileName}</strong>
                  <span>
                    {t('pair.offerFrom', {
                      device: deviceLabel(offer.from),
                      size: formatBytes(offer.size),
                    })}
                  </span>
                </div>
                <div className="pair-row-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy === `offer:${offer.id}`}
                    onClick={() => accept(offer)}
                  >
                    <Download size={16} />
                    {t('pair.accept')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={busy === `offer:${offer.id}`}
                    onClick={() => decline(offer)}
                  >
                    {t('pair.decline')}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {view === 'pair' ? (
        <>
          <p className="pair-subtitle">{t('pair.subtitle')}</p>
          {localOnly ? (
            <p className="pair-notice">{t('pair.ownNodeOnly')}</p>
          ) : null}

          {state?.localPublicKey ? (
            <p className="pair-local">
              {t('pair.localDevice')}{' '}
              <code>{deviceLabel(state.localPublicKey)}</code>
            </p>
          ) : null}

          <SegmentedControl<PairRole>
            ariaLabel={t('pair.role')}
            className="pair-role"
            options={roleOptions}
            value={role}
            onChange={setRole}
          />

          <div className="pair-primary">
            {role === 'host' ? (
              session?.role === 'host' && waiting ? (
                <>
                  <div className="pair-code" aria-label={t('pair.code')}>
                    {session.code}
                  </div>
                  <p className="pair-hint">{t('pair.codeHint')}</p>
                  <div className="pair-actions">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() =>
                        navigator.clipboard.writeText(session.code)
                      }
                    >
                      <Copy size={17} />
                      {t('pair.copy')}
                    </button>
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={localOnly || busy === 'session'}
                  onClick={() => start('host')}
                >
                  <Link2 size={18} />
                  {t('pair.create')}
                </button>
              )
            ) : (
              <div className="pair-join">
                <label htmlFor="pair-code-input">{t('pair.code')}</label>
                <div className="pair-input-row">
                  <input
                    id="pair-code-input"
                    className="input pair-input"
                    inputMode="numeric"
                    maxLength={6}
                    pattern="\d{6}"
                    placeholder="000000"
                    readOnly={waiting}
                    value={code}
                    onChange={event =>
                      setCode(event.target.value.replace(/\D/g, '').slice(0, 6))
                    }
                  />
                  <button
                    type="button"
                    className="btn btn-icon"
                    disabled={waiting}
                    onClick={pasteCode}
                    aria-label={t('pair.paste')}
                    title={t('pair.paste')}
                  >
                    <ClipboardPaste size={18} />
                  </button>
                </div>
                {!(session?.role === 'join' && waiting) ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={
                      localOnly || busy === 'session' || !/^\d{6}$/.test(code)
                    }
                    onClick={() => start('join')}
                  >
                    <Link2 size={18} />
                    {t('pair.start')}
                  </button>
                ) : null}
              </div>
            )}

            {session && session.role === role ? (
              <div className={`pair-status is-${session.status}`}>
                {waiting ? (
                  <LoaderCircle size={21} className="ping-spin" />
                ) : null}
                <strong>
                  {t(sessionStatusKey(session))}
                  {session.status === 'success' && session.remotePublicKey
                    ? ` · ${deviceLabel(session.remotePublicKey)}`
                    : ''}
                </strong>
                {waiting ? <span>{remainingSeconds}s</span> : null}
                {waiting ? (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={busy === 'session'}
                    onClick={cancel}
                  >
                    <X size={17} />
                    {t('pair.cancel')}
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        </>
      ) : (
        <div className="pair-devices">
          {state && state.devices.length === 0 ? (
            <p className="pair-empty">{t('pair.devicesEmpty')}</p>
          ) : null}
          <ul className="pair-list">
            {state?.devices.map(device => (
              <li key={device.publicKey} className="pair-row">
                <div className="pair-row-main">
                  <strong>
                    <code>{deviceLabel(device.publicKey)}</code>
                  </strong>
                  <span
                    className={`pair-presence${device.online ? ' is-online' : ''}`}
                  >
                    {t(device.online ? 'pair.online' : 'pair.offline')}
                  </span>
                </div>
                <div className="pair-row-actions">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={!device.online || Boolean(busy)}
                    onClick={() => ping(device)}
                  >
                    <Radio size={16} />
                    {t('pair.ping')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!device.online || Boolean(busy)}
                    onClick={() =>
                      fileInputs.current.get(device.publicKey)?.click()
                    }
                  >
                    {busy === `send:${device.publicKey}` ? (
                      <LoaderCircle size={16} className="ping-spin" />
                    ) : (
                      <Send size={16} />
                    )}
                    {t(
                      busy === `send:${device.publicKey}`
                        ? 'pair.sending'
                        : 'pair.sendFile'
                    )}
                  </button>
                  <input
                    type="file"
                    className="pair-file-input"
                    ref={element => {
                      if (element) {
                        fileInputs.current.set(device.publicKey, element)
                      } else {
                        fileInputs.current.delete(device.publicKey)
                      }
                    }}
                    onChange={event => {
                      const file = event.target.files?.[0]
                      event.target.value = ''
                      if (file) void sendFile(device, file)
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={localOnly || Boolean(busy)}
                    onClick={() => unpair(device)}
                  >
                    <Unlink size={16} />
                    {t('pair.unpair')}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {notice ? <p className="pair-notice">{notice}</p> : null}
      {error ? <p className="pair-error">{error}</p> : null}
    </section>
  )
}
