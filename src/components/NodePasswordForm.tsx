import { useState } from 'react'
import { LockKeyhole } from 'lucide-react'
import { useI18n, type MessageKey } from '~/lib/i18n'
import { signInNodeAdmin } from '~server/src/utils/api'

interface NodePasswordFormProps {
  /** The node to sign in to. */
  url: string
  /** Gets an invite of the node, for the lasting connection to it. */
  onSignedIn: (invite: string) => void | Promise<void>
}

function getErrorKey(result: { code?: string }): MessageKey {
  if (result.code === 'INVALID_ADMIN_PASSWORD')
    return 'nodePassword.error.wrong'
  if (result.code === 'TOO_MANY_ATTEMPTS') return 'nodePassword.error.wait'
  return 'nodePassword.error.failed'
}

/** Sign-in for the owner of a node that has an administration password. */
export function NodePasswordForm({ url, onSignedIn }: NodePasswordFormProps) {
  const { t } = useI18n()
  const [password, setPassword] = useState('')
  const [errorKey, setErrorKey] = useState<MessageKey | null>(null)
  const [isSigningIn, setIsSigningIn] = useState(false)

  async function signIn() {
    setErrorKey(null)
    setIsSigningIn(true)
    try {
      const result = await signInNodeAdmin({ url, password })
      if (result.ok === false) {
        setErrorKey(getErrorKey(result))
        return
      }
      setPassword('')
      await onSignedIn(result.invite)
    } finally {
      setIsSigningIn(false)
    }
  }

  return (
    <form
      className="connect-form ui-glass-surface"
      onSubmit={event => {
        event.preventDefault()
        void signIn()
      }}
    >
      <h2 className="connect-section-title">
        <LockKeyhole size={14} />
        {t('nodePassword.title')}
      </h2>
      <p className="connect-field-hint">{t('nodePassword.desc')}</p>
      <label className="connect-field">
        <span className="connect-field-label">{t('nodePassword.label')}</span>
        <input
          className="input input-compact"
          type="password"
          value={password}
          onChange={event => setPassword(event.target.value)}
          aria-invalid={errorKey === 'nodePassword.error.wrong' || undefined}
          autoComplete="current-password"
        />
        {url.startsWith('http:') && (
          <span className="connect-field-hint">
            {t('nodePassword.httpHint')}
          </span>
        )}
      </label>
      {errorKey && (
        <p className="connect-form-error" role="alert">
          {t(errorKey)}
        </p>
      )}
      <button
        type="submit"
        className="btn btn-primary btn-full"
        disabled={isSigningIn || !password}
      >
        {isSigningIn ? t('nodePassword.signingIn') : t('nodePassword.submit')}
      </button>
    </form>
  )
}
