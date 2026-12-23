import { useI18n } from '~/lib/i18n'

/** Shown while the app is still looking for a node, before a page decides. */
export function NodeCheckPending() {
  const { t } = useI18n()
  return (
    <main className="node-check-pending" aria-live="polite">
      <span className="spinner" />
      <span>{t('connect.checking')}</span>
    </main>
  )
}
