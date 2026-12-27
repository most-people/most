import { useEffect } from 'react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { Eye, EyeOff } from 'lucide-react'
import { useUserStore } from '~/stores/userStore'
import { SafeImage } from '~/components/SafeImage'
import { PasswordLengthHint } from '~/components/PasswordLengthHint'
import { MarketingHeader } from '~/components/MarketingHeader'
import { MarketingLayout } from '~/components/MarketingLayout'
import { useI18n } from '~/lib/i18n'
import { shortAddress } from '~/lib/format'
import { getCachedAvatar } from '~/lib/avatarCache'
import { safeRedirect } from '~/lib/accessRedirect'

export default function LoginPage() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const { redirect } = useSearch({ from: '/login/' })
  const identityReady = useUserStore(s => s.identityReady)
  const signedIn = useUserStore(s => Boolean(s.identity))
  const loginUsername = useUserStore(s => s.loginUsername)
  const loginPassword = useUserStore(s => s.loginPassword)
  const showPassword = useUserStore(s => s.showPassword)
  const loginPreviewAddress = useUserStore(s => s.loginPreviewAddress)
  const hasPreviewedAvatar = useUserStore(s => s.hasPreviewedAvatar)
  const loginLoading = useUserStore(s => s.loginLoading)
  const loginError = useUserStore(s => s.loginError)
  const setLoginUsername = useUserStore(s => s.setLoginUsername)
  const setLoginPassword = useUserStore(s => s.setLoginPassword)
  const togglePassword = useUserStore(s => s.togglePassword)
  const previewLoginIdentity = useUserStore(s => s.previewLoginIdentity)
  const loginUser = useUserStore(s => s.loginUser)
  const resetLoginForm = useUserStore(s => s.resetLoginForm)

  useEffect(() => resetLoginForm, [resetLoginForm])

  // Signed in (just now, or already when the page opened): go back.
  useEffect(() => {
    if (!identityReady || !signedIn) return
    void navigate({ href: safeRedirect(redirect), replace: true })
  }, [identityReady, navigate, redirect, signedIn])

  const previewLabel = loginPreviewAddress
    ? shortAddress(loginPreviewAddress)
    : 'Most People'

  // Enter works at both steps: first it checks the address, then signs in.
  function handleSubmit() {
    if (hasPreviewedAvatar) void loginUser()
    else void previewLoginIdentity()
  }

  return (
    <MarketingLayout header={<MarketingHeader />}>
      <section className="access-page">
        <form
          className="access-page-card ui-glass-surface"
          onSubmit={event => {
            event.preventDefault()
            handleSubmit()
          }}
        >
          <h1 className="access-page-title">{t('login.title')}</h1>
          <p className="access-page-hint">{t('login.hint')}</p>
          <div className="login-modal-body">
            <SafeImage
              className="login-avatar-preview"
              src={
                loginPreviewAddress
                  ? getCachedAvatar(loginPreviewAddress)
                  : '/avatar.png'
              }
              alt="avatar"
              referrerPolicy="no-referrer"
            />
            <p className="login-tip">{previewLabel}</p>
            {loginError && <p className="login-error">{t(loginError)}</p>}
            <input
              type="text"
              className="input input-compact"
              placeholder={t('login.username.placeholder')}
              value={loginUsername}
              onChange={event => setLoginUsername(event.target.value)}
              autoComplete="username"
              autoFocus
            />
            <div className="login-password-wrapper">
              <input
                type={showPassword ? 'text' : 'password'}
                className="input input-compact"
                placeholder={t('login.password.placeholder')}
                value={loginPassword}
                onChange={event => setLoginPassword(event.target.value)}
                autoComplete="current-password"
              />
              <button
                className="login-password-toggle"
                type="button"
                onClick={togglePassword}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            <PasswordLengthHint password={loginPassword} />
            <div className="login-buttons-row">
              {hasPreviewedAvatar ? (
                <>
                  <button className="btn btn-secondary" disabled type="button">
                    {t('login.previewed')}
                  </button>
                  <button
                    className="btn btn-primary"
                    disabled={loginLoading}
                    type="submit"
                  >
                    {loginLoading ? t('login.loading') : t('common.confirm')}
                  </button>
                </>
              ) : (
                <button
                  className="btn btn-secondary"
                  disabled={loginLoading}
                  type="submit"
                >
                  {t('login.preview')}
                </button>
              )}
            </div>
          </div>
        </form>
      </section>
    </MarketingLayout>
  )
}
