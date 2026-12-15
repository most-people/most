import { useNavigate, useSearch } from '@tanstack/react-router'
import RemoteNodeConnectPanel from '~/components/RemoteNodeConnectPanel'
import { MarketingHeader } from '~/components/MarketingHeader'
import { MarketingLayout } from '~/components/MarketingLayout'
import { useI18n } from '~/lib/i18n'
import { safeRedirect } from '~/lib/accessRedirect'

export default function ConnectPage() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const { redirect } = useSearch({ from: '/connect/' })

  // Opened from a page that needed a node: go back once connected. Opened
  // directly (to switch nodes), stay here.
  const handleConnected = redirect
    ? () => {
        void navigate({ href: safeRedirect(redirect), replace: true })
      }
    : undefined

  return (
    <MarketingLayout header={<MarketingHeader />}>
      <section className="access-page">
        <div className="access-page-card connect-page-card ui-glass-surface">
          <h1 className="access-page-title">{t('connectModal.title')}</h1>
          <RemoteNodeConnectPanel
            variant="drawer"
            onConnected={handleConnected}
          />
        </div>
      </section>
    </MarketingLayout>
  )
}
