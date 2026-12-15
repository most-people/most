import { useState } from 'react'
import { useI18n } from '~/lib/i18n'
import type { useAccountSync } from '~/features/profile/useAccountSync'
import { useAppStore } from '~/stores/useAppStore'

interface ProfileAccountSyncPanelProps {
  sync: ReturnType<typeof useAccountSync>
}

export function ProfileAccountSyncPanel({
  sync,
}: ProfileAccountSyncPanelProps) {
  const { t } = useI18n()
  const hasBackend = useAppStore(s => s.hasBackend)
  const [saving, setSaving] = useState(false)

  const toggleKeepAll = async (enabled: boolean) => {
    setSaving(true)
    try {
      await sync.setKeepAllFiles(enabled)
    } catch {
      // 开关以节点返回的状态为准，失败时已重新读取。
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div className="profile-row">
        <div className="profile-row-text">
          <h3>{t('profile.section.sync')}</h3>
          <p>{t('profile.section.sync.desc')}</p>
          {!sync.available
            ? hasBackend === false && (
                <p className="profile-row-note">
                  {t('profile.sync.needsNode')}
                </p>
              )
            : sync.devices > 0 && (
                <p
                  className={
                    sync.devices > 1
                      ? 'profile-row-note'
                      : 'profile-row-note is-error'
                  }
                >
                  {sync.devices > 1
                    ? t('profile.sync.devices', { count: sync.devices })
                    : t('profile.sync.onlyDevice')}
                </p>
              )}
        </div>
      </div>
      {sync.available && (
        <div className="profile-row">
          <div className="profile-row-text">
            <h3>{t('profile.sync.keepAll')}</h3>
            <p>{t('profile.sync.keepAllDesc')}</p>
            {sync.keepAllFiles && sync.missingFiles > 0 && (
              <p className="profile-row-note">
                {t('profile.sync.missingFiles', { count: sync.missingFiles })}
              </p>
            )}
          </div>
          <label className="setting-switch">
            <input
              type="checkbox"
              aria-label={t('profile.sync.keepAll')}
              checked={sync.keepAllFiles}
              disabled={saving}
              onChange={e => void toggleKeepAll(e.target.checked)}
            />
          </label>
        </div>
      )}
    </>
  )
}
