import { useEffect, useState } from 'react'
import { useI18n } from '~/lib/i18n'
import {
  disableChatNotifications,
  enableChatNotifications,
  getChatNotificationState,
} from '~/lib/chatNotifications.js'
import { useAppStore } from '~/stores/useAppStore'

export function ProfileNotificationSetting() {
  const { t } = useI18n()
  const addToast = useAppStore(state => state.addToast)
  // Read after mounting: the page is prerendered without a browser.
  const [state, setState] =
    useState<ReturnType<typeof getChatNotificationState>>('unsupported')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const refresh = () => setState(getChatNotificationState())
    refresh()
    // The permission may be changed in the browser or system meanwhile.
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [])

  if (state === 'unsupported') return null

  async function toggle(enabled: boolean) {
    setSaving(true)
    try {
      setState(
        enabled
          ? await enableChatNotifications({
              title: 'MostBox',
              body: t('profile.notifications.enabled'),
            })
          : disableChatNotifications()
      )
    } catch {
      addToast(t('profile.notifications.failed'), 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="profile-row">
      <div className="profile-row-text">
        <span className="profile-row-label">{t('profile.notifications')}</span>
        <p className="profile-row-note">
          {t(
            state === 'blocked'
              ? 'profile.notifications.blocked'
              : 'profile.notifications.desc'
          )}
        </p>
      </div>
      <label className="setting-switch">
        <input
          type="checkbox"
          aria-label={t('profile.notifications')}
          checked={state === 'on'}
          disabled={saving || state === 'blocked'}
          onChange={event => void toggle(event.target.checked)}
        />
      </label>
    </div>
  )
}
