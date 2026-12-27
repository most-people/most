import { LOCALES, localeNames, useI18n, type MessageKey } from '~/lib/i18n'
import type { AppearancePreference } from '~/lib/appearance'
import { useAppStore } from '~/stores/useAppStore'
import { ProfileNotificationSetting } from '~/features/profile/ProfileNotificationSetting'
import { ProfileCollapsible } from '~/features/profile/ProfileCollapsible'

const APPEARANCE_OPTIONS: Array<{
  value: AppearancePreference
  labelKey: MessageKey
}> = [
  { value: 'system', labelKey: 'common.appearance.system' },
  { value: 'light', labelKey: 'common.appearance.light' },
  { value: 'dark', labelKey: 'common.appearance.dark' },
]

export function ProfileAppearanceSettings() {
  const { locale, setLocale, t } = useI18n()
  const appearance = useAppStore(state => state.appearance)
  const setAppearance = useAppStore(state => state.setAppearance)

  return (
    <ProfileCollapsible title={t('profile.section.system')} defaultOpen>
      <div className="profile-row is-stacked">
        <span className="profile-row-label">{t('profile.section.theme')}</span>
        <div
          className="profile-appearance-options"
          role="radiogroup"
          aria-label={t('profile.section.theme')}
        >
          {APPEARANCE_OPTIONS.map(option => {
            const selected = option.value === appearance

            return (
              <button
                key={option.value}
                type="button"
                className={[
                  'profile-appearance-option',
                  selected ? 'selected' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                role="radio"
                aria-checked={selected}
                onClick={() => setAppearance(option.value)}
              >
                <span
                  className={`profile-theme-preview is-${option.value}`}
                  aria-hidden="true"
                >
                  <span className="profile-theme-preview-handle" />
                  <span className="profile-theme-preview-rule" />
                  <span className="profile-theme-preview-window">
                    <span className="profile-theme-preview-row is-short" />
                    <span className="profile-theme-preview-row" />
                    <span className="profile-theme-preview-divider" />
                    <span className="profile-theme-preview-row is-short" />
                    <span className="profile-theme-preview-row" />
                  </span>
                </span>
                <span className="profile-appearance-option-label">
                  {t(option.labelKey)}
                </span>
              </button>
            )
          })}
        </div>
      </div>
      <div className="profile-row is-stacked">
        <span className="profile-row-label">{t('profile.label.language')}</span>
        <div className="profile-language-options">
          <div
            className="profile-segmented"
            role="radiogroup"
            aria-label={t('common.locale.choose')}
          >
            {LOCALES.map(item => (
              <button
                key={item}
                type="button"
                role="radio"
                className="profile-segmented-option"
                aria-checked={item === locale}
                onClick={() => {
                  if (item !== locale) setLocale(item)
                }}
              >
                {localeNames[item]}
              </button>
            ))}
          </div>
        </div>
      </div>
      <ProfileNotificationSetting />
    </ProfileCollapsible>
  )
}
