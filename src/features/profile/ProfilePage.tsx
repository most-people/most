import { useEffect, useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { Check, ChevronRight, Dices, LogOut, User, X } from 'lucide-react'
import { CopyButton } from '~/components/CopyButton'
import { MarketingHeader } from '~/components/MarketingHeader'
import { MarketingLayout } from '~/components/MarketingLayout'
import { SafeImage } from '~/components/SafeImage'
import { ModalOverlay } from '~/components/ui'
import { useAppStore } from '~/stores/useAppStore'
import { useUserStore } from '~/stores/userStore'
import { buildLoginHref } from '~/lib/accessRedirect'
import { useI18n, type MessageKey } from '~/lib/i18n'
import {
  normalizeLocalizedTag,
  selectExactLocalizedTag,
  selectLocalizedTag,
} from '~/lib/localizedTag'
import { ProfileAppearanceSettings } from '~/features/profile/ProfileAppearanceSettings'
import { ProfileCollapsible } from '~/features/profile/ProfileCollapsible'
import { ProfileAccountSyncPanel } from '~/features/profile/ProfileAccountSyncPanel'
import { useAccountSync } from '~/features/profile/useAccountSync'
import { ProfileDeviceCertPanel } from '~/features/profile/ProfileDeviceCertPanel'
import { getCachedAvatar, useAvatarStyles } from '~/lib/avatarCache'
import {
  loadRecentCustomAvatar,
  saveRecentCustomAvatar,
} from '~/lib/recentCustomAvatar'
import { api } from '~server/src/utils/api'
import { getApiErrorMessage } from '~/lib/apiError'
import {
  avatarStyles,
  loadAvatarStyle,
  createRandomAvatarValue,
  createStyleAvatarValue,
  getRandomAvatarStyle,
  getStyleAvatarSeed,
  isRandomAvatarValue,
} from '~server/src/utils/avatar.js'

type AvatarOption = {
  value: string
  labelKey: MessageKey
}

const avatarStyleOptions = avatarStyles.map(style => ({
  style,
  labelKey: `profile.avatarStyle.${style}` as MessageKey,
}))

// Style thumbnails show the avatar a click would pick (same seed), so cache
// them by value instead of redrawing every style on each render.
const stylePreviews = new Map<string, string>()

function getStylePreview(value: string) {
  let preview = stylePreviews.get(value)
  if (!preview) {
    preview = getCachedAvatar('', value)
    // Keep only drawn previews: a style still loading gives a placeholder.
    if (preview.startsWith('data:')) stylePreviews.set(value, preview)
  }
  return preview
}

function isSupportedAvatarValue(value: string) {
  if (isRandomAvatarValue(value)) return true
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

export default function ProfilePage() {
  useAvatarStyles()
  // The style picker shows every style.
  useEffect(() => {
    for (const style of avatarStyles) loadAvatarStyle(style).catch(() => {})
  }, [])
  const { locale, localeName, t } = useI18n()
  const addToast = useAppStore(s => s.addToast)
  const hasBackend = useAppStore(s => s.hasBackend)
  const identity = useUserStore(s => s.identity)
  const navigate = useNavigate()
  const setUserIdentity = useUserStore(s => s.setUserIdentity)
  const logoutUser = useUserStore(s => s.logoutUser)
  const [displayNameDraft, setDisplayNameDraft] = useState('')
  const [tagDraft, setTagDraft] = useState('')
  const [tagError, setTagError] = useState('')
  const [avatarUrlDraft, setAvatarUrlDraft] = useState('')
  const [avatarUrlError, setAvatarUrlError] = useState('')
  // Last custom avatar URL (localStorage, cleared on logout), so picking a
  // built-in avatar keeps the "custom" option to switch back.
  const [recentCustomAvatar, setRecentCustomAvatar] = useState('')
  const [avatarStyle, setAvatarStyle] = useState(
    () => getRandomAvatarStyle(identity?.avatar) || avatarStyles[0]
  )
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false)
  const accountSync = useAccountSync()
  const header = <MarketingHeader />

  useEffect(() => {
    if (!identity) {
      setDisplayNameDraft('')
      setAvatarUrlDraft('')
      setAvatarUrlError('')
      return
    }
    setDisplayNameDraft(identity.displayName || identity.username)
    const avatar = identity.avatar || ''
    const isCustom = Boolean(avatar) && !isRandomAvatarValue(avatar)
    const style = getRandomAvatarStyle(avatar)
    if (style) setAvatarStyle(style)
    setAvatarUrlDraft(avatar)
    setAvatarUrlError('')
    if (isCustom) {
      saveRecentCustomAvatar(avatar)
      setRecentCustomAvatar(avatar)
    } else {
      const stored = loadRecentCustomAvatar()
      setRecentCustomAvatar(
        stored && !isRandomAvatarValue(stored) && isSupportedAvatarValue(stored)
          ? stored
          : ''
      )
    }
  }, [identity])

  useEffect(() => {
    setTagDraft(selectExactLocalizedTag(identity?.tag, locale))
    setTagError('')
  }, [identity?.tag, locale])

  const keys = identity?.publicKeys
    ? {
        ed_public_key: identity.publicKeys.ed25519,
        public_key: identity.publicKeys.x25519,
      }
    : null

  if (!identity) {
    return (
      <MarketingLayout header={header}>
        <section className="profile-page">
          <div className="profile-container">
            <div className="profile-empty profile-signed-out-card ui-glass-surface">
              <div className="profile-empty-icon">
                <User size={34} />
              </div>
              <h1>{t('profile.signedOut.title')}</h1>
              <p>{t('profile.signedOut.desc')}</p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void navigate({ href: buildLoginHref() })}
              >
                <User size={16} />
                {t('account.signIn')}
              </button>
            </div>
            <ProfileAppearanceSettings />
          </div>
        </section>
      </MarketingLayout>
    )
  }

  const activeAvatar = identity.avatar || ''
  const address = identity.address.toLowerCase()
  // Style buttons keep the current seed and only swap the style; without a
  // style avatar they start from the address tail. Only the dice reseeds.
  const styleSeed = getStyleAvatarSeed(activeAvatar) || address.slice(-16)
  const activeIsRandom = isRandomAvatarValue(activeAvatar)
  const draftAvatar = avatarUrlDraft.trim()
  const customAvatarValue =
    activeAvatar && !activeIsRandom ? activeAvatar : recentCustomAvatar
  const displayedAvatarOptions: AvatarOption[] = [
    { value: '', labelKey: 'profile.avatar.address' },
    ...(customAvatarValue
      ? [
          {
            value: customAvatarValue,
            labelKey: 'profile.avatar.custom' as const,
          },
        ]
      : []),
    ...(activeIsRandom
      ? [{ value: activeAvatar, labelKey: 'profile.avatar.random' as const }]
      : []),
  ]
  const avatarSrc = getCachedAvatar(identity.address, identity.avatar)
  const displayTag = selectLocalizedTag(identity.tag, locale)
  const shortAddress = `${address.slice(0, 6)}…${address.slice(-4)}`
  const savedDisplayName = identity.displayName || identity.username
  const savedTag = selectExactLocalizedTag(identity.tag, locale)
  const profileDirty =
    displayNameDraft.trim() !== savedDisplayName || tagDraft.trim() !== savedTag
  const canSaveAvatarUrl = draftAvatar !== activeAvatar
  async function saveBackendProfile(nextIdentity) {
    if (hasBackend !== true) return
    try {
      await api
        .put('/api/user/profile', {
          json: {
            displayName: nextIdentity.displayName || nextIdentity.username,
            avatar: nextIdentity.avatar || '',
            tag: nextIdentity.tag,
            updatedAt: nextIdentity.profileUpdatedAt || Date.now(),
          },
        })
        .json()
    } catch (err) {
      addToast(
        await getApiErrorMessage(err, t('profile.error.profileSaveFailed')),
        'error'
      )
    }
  }

  function updateAvatar(nextAvatar?: string) {
    if (!identity) return
    const nextIdentity = {
      ...identity,
      avatar: nextAvatar || undefined,
      profileUpdatedAt: Date.now(),
    }
    setUserIdentity(nextIdentity)
    void saveBackendProfile(nextIdentity)
    setAvatarUrlError('')
  }

  function handleSaveProfile() {
    if (!identity) return
    const displayName = displayNameDraft.trim() || identity.username
    const normalizedDraft = normalizeLocalizedTag(tagDraft)
    if (tagDraft.trim() && !normalizedDraft?.default) {
      setTagError(t('profile.tag.invalid'))
      return
    }

    const nextTagValues = Object.fromEntries(
      Object.entries(identity.tag || {}).filter(
        ([key]) => key.toLowerCase() !== locale.toLowerCase()
      )
    )
    if (normalizedDraft?.default) {
      nextTagValues[locale] = normalizedDraft.default
    }
    const nextIdentity = {
      ...identity,
      displayName,
      tag: normalizeLocalizedTag(nextTagValues) || null,
      profileUpdatedAt: Date.now(),
    }
    setUserIdentity(nextIdentity)
    void saveBackendProfile(nextIdentity)
    setDisplayNameDraft(displayName)
    setTagError('')
    addToast(t('profile.toast.saved'), 'success')
  }

  function handleSaveAvatarUrl() {
    const nextUrl = avatarUrlDraft.trim()
    if (!nextUrl) {
      updateAvatar(undefined)
      return
    }
    if (!isSupportedAvatarValue(nextUrl)) {
      setAvatarUrlError(t('profile.error.avatarInvalid'))
      return
    }
    updateAvatar(nextUrl)
  }

  function handleLogout() {
    setShowLogoutConfirm(false)
    void logoutUser()
  }

  return (
    <MarketingLayout header={header}>
      <section className="profile-page">
        <div className="profile-container">
          <header className="profile-hero">
            <SafeImage
              className="profile-hero-avatar"
              src={avatarSrc}
              alt=""
              referrerPolicy="no-referrer"
            />
            <div className="profile-hero-main">
              <div className="profile-hero-name">
                <h1>{savedDisplayName}</h1>
                {displayTag && (
                  <span className="profile-user-tag" translate="no">
                    {displayTag}
                  </span>
                )}
              </div>
              <div className="profile-hero-address">
                <code translate="no" title={address}>
                  {shortAddress}
                </code>
                <CopyButton text={address} className="profile-hero-action" />
              </div>
              {accountSync.available && accountSync.devices > 0 && (
                <p
                  className={
                    accountSync.devices > 1
                      ? 'profile-hero-devices'
                      : 'profile-hero-devices is-warning'
                  }
                >
                  {accountSync.devices > 1
                    ? t('profile.sync.devices', { count: accountSync.devices })
                    : t('profile.sync.onlyDevice')}
                </p>
              )}
            </div>
          </header>

          <ProfileCollapsible title={t('profile.section.profile')}>
            <form
              onSubmit={event => {
                event.preventDefault()
                handleSaveProfile()
              }}
            >
              <div className="profile-row is-field">
                <span className="profile-row-label">
                  {t('profile.section.avatar')}
                </span>
                <div className="profile-field-stack">
                  <div className="profile-avatar-grid" role="list">
                    {displayedAvatarOptions.map(option => {
                      const selected = activeAvatar === option.value
                      return (
                        <button
                          key={option.value || 'address'}
                          type="button"
                          className={[
                            'profile-avatar-option',
                            selected ? 'selected' : '',
                          ]
                            .filter(Boolean)
                            .join(' ')}
                          onClick={() => updateAvatar(option.value)}
                          aria-pressed={selected}
                          aria-label={t(option.labelKey)}
                          title={t(option.labelKey)}
                        >
                          <SafeImage
                            src={getCachedAvatar(
                              identity.address,
                              option.value
                            )}
                            alt=""
                            referrerPolicy="no-referrer"
                          />
                          {selected && (
                            <span className="profile-avatar-check">
                              <Check size={10} strokeWidth={3} />
                            </span>
                          )}
                        </button>
                      )
                    })}
                    <button
                      type="button"
                      className="profile-avatar-option is-shuffle"
                      onClick={() =>
                        updateAvatar(createRandomAvatarValue(avatarStyle))
                      }
                      aria-label={t('profile.avatar.shuffle')}
                      title={t('profile.avatar.shuffle')}
                    >
                      <Dices size={20} />
                    </button>
                  </div>
                  <div className="profile-avatar-styles">
                    {avatarStyleOptions.map(option => {
                      const selected = avatarStyle === option.style
                      const value = createStyleAvatarValue(
                        option.style,
                        styleSeed
                      )
                      return (
                        <button
                          key={option.style}
                          type="button"
                          className={[
                            'btn btn-secondary btn-sm profile-avatar-style',
                            selected ? 'selected' : '',
                          ]
                            .filter(Boolean)
                            .join(' ')}
                          onClick={() => updateAvatar(value)}
                          aria-pressed={selected}
                        >
                          <img src={getStylePreview(value)} alt="" />
                          {t(option.labelKey)}
                        </button>
                      )
                    })}
                  </div>
                  <div className="profile-inline-field">
                    <input
                      id="profile-avatar-url"
                      className="input"
                      value={avatarUrlDraft}
                      onChange={event => {
                        setAvatarUrlDraft(event.target.value)
                        setAvatarUrlError('')
                      }}
                      onKeyDown={event => {
                        if (event.key !== 'Enter') return
                        event.preventDefault()
                        if (canSaveAvatarUrl) handleSaveAvatarUrl()
                      }}
                      placeholder={t('profile.label.customAvatar')}
                      aria-label={t('profile.label.customAvatar')}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={handleSaveAvatarUrl}
                      disabled={!canSaveAvatarUrl}
                    >
                      {t('profile.action.save')}
                    </button>
                  </div>
                  {avatarUrlError && (
                    <p className="profile-error">{avatarUrlError}</p>
                  )}
                </div>
              </div>

              <label className="profile-row is-field">
                <span className="profile-row-label">
                  {t('profile.label.displayName')}
                </span>
                <input
                  className="input"
                  value={displayNameDraft}
                  onChange={event => setDisplayNameDraft(event.target.value)}
                  placeholder={t('nav.displayNamePlaceholder')}
                />
              </label>

              <label className="profile-row is-field">
                <span className="profile-row-label">
                  {t('profile.label.tag', { locale: localeName })}
                </span>
                <span className="profile-field-stack">
                  <span className="profile-tag-input-control">
                    <input
                      className="input"
                      value={tagDraft}
                      onChange={event => {
                        setTagDraft(event.target.value)
                        setTagError('')
                      }}
                      placeholder={t('profile.tag.placeholder')}
                      aria-invalid={Boolean(tagError)}
                      aria-describedby={
                        tagError ? 'profile-tag-error' : undefined
                      }
                    />
                    {tagDraft && (
                      <button
                        type="button"
                        className="profile-tag-input-clear"
                        onClick={() => {
                          setTagDraft('')
                          setTagError('')
                        }}
                        aria-label={t('profile.action.clearTagInput')}
                        title={t('profile.action.clearTagInput')}
                      >
                        <X size={14} />
                      </button>
                    )}
                  </span>
                  {tagError && (
                    <span id="profile-tag-error" className="profile-error">
                      {tagError}
                    </span>
                  )}
                </span>
              </label>

              <div className="profile-row is-field">
                <span className="profile-row-label">
                  {t('profile.label.username')}
                </span>
                <code className="profile-row-value" translate="no">
                  {identity.username}
                </code>
              </div>

              <div className="profile-card-footer">
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={!profileDirty}
                >
                  {t('profile.action.save')}
                </button>
              </div>
            </form>
          </ProfileCollapsible>

          <ProfileCollapsible title={t('profile.section.accountGroup')}>
            <ProfileAccountSyncPanel sync={accountSync} />
            <ProfileDeviceCertPanel />
          </ProfileCollapsible>

          <ProfileAppearanceSettings />

          <ProfileCollapsible title={t('profile.section.advanced')}>
            {keys && (
              <>
                <ProfileKeyRow
                  title={t('web3.label.ed25519Public')}
                  value={keys.ed_public_key}
                />
                <ProfileKeyRow
                  title={t('web3.label.x25519Public')}
                  value={keys.public_key}
                />
              </>
            )}
            <Link
              to="/web3/"
              hash="wallet"
              className="profile-row profile-row-link"
            >
              <div className="profile-row-text">
                <h3>{t('profile.action.openWallet')}</h3>
              </div>
              <ChevronRight size={16} className="profile-row-chevron" />
            </Link>
          </ProfileCollapsible>

          <button
            type="button"
            className="btn profile-logout ui-glass-surface"
            onClick={() => setShowLogoutConfirm(true)}
          >
            <LogOut size={16} />
            {t('account.logoutTitle')}
          </button>
        </div>
      </section>
      {showLogoutConfirm && (
        <ModalOverlay
          className="modal-overlay-wide"
          onClose={() => setShowLogoutConfirm(false)}
        >
          <div
            className="confirm-modal profile-logout-modal"
            onClick={event => event.stopPropagation()}
          >
            <div className="modal-header">
              <h3>{t('account.logoutTitle')}</h3>
              <button
                type="button"
                className="btn btn-icon"
                onClick={() => setShowLogoutConfirm(false)}
                aria-label={t('common.close')}
              >
                <X size={18} />
              </button>
            </div>
            <p className="profile-logout-reminder">
              {t('profile.logout.reminder')}
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowLogoutConfirm(false)}
              >
                <X size={16} />
                {t('common.cancel')}
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={handleLogout}
              >
                <LogOut size={16} />
                {t('account.logout')}
              </button>
            </div>
          </div>
        </ModalOverlay>
      )}
    </MarketingLayout>
  )
}

function ProfileKeyRow({ title, value }: { title: string; value: string }) {
  return (
    <div className="profile-row">
      <div className="profile-row-text">
        <h3>{title}</h3>
        <code className="profile-row-value" translate="no">
          {value}
        </code>
      </div>
      <CopyButton text={value} />
    </div>
  )
}
