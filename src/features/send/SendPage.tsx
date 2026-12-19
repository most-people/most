import { useEffect, useState, type ReactNode } from 'react'
import { Link2, MonitorSmartphone } from 'lucide-react'
import AppShell from '~/components/AppShell'
import { AppTop } from '~/components/AppTop'
import { PairPanel, type PairView } from '~/components/PairPanel'
import { useI18n, type MessageKey } from '~/lib/i18n'
import { useRequireNode } from '~/lib/accessRedirect'
import { NodeCheckPending } from '~/components/NodeCheckPending'

const views: { id: PairView; labelKey: MessageKey; icon: ReactNode }[] = [
  { id: 'pair', labelKey: 'pair.view.pair', icon: <Link2 size={18} /> },
  {
    id: 'devices',
    labelKey: 'pair.devices',
    icon: <MonitorSmartphone size={18} />,
  },
]

function getHashView(): PairView {
  return window.location.hash === '#devices' ? 'devices' : 'pair'
}

function SendPageContent() {
  const { t } = useI18n()
  const [view, setView] = useState<PairView>('pair')

  useEffect(() => {
    setView(getHashView())
    const onHashChange = () => setView(getHashView())
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  const switchView = (id: PairView) => {
    setView(id)
    window.location.hash = id
  }

  const current = views.find(item => item.id === view) ?? views[0]

  return (
    <AppShell
      sidebar={({ closeSidebar }) => (
        <>
          <AppTop onNavigate={closeSidebar} />
          <nav className="sidebar-nav">
            {views.map(item => (
              <button
                key={item.id}
                onClick={() => {
                  switchView(item.id)
                  closeSidebar()
                }}
                className={`sidebar-nav-btn ${view === item.id ? 'active' : ''}`}
              >
                {item.icon}
                <span>{t(item.labelKey)}</span>
              </button>
            ))}
          </nav>
        </>
      )}
      headerTitle={<h2 className="header-title">{t(current.labelKey)}</h2>}
    >
      <div className="send-page">
        <div className="send-container">
          <PairPanel view={view} />
        </div>
      </div>
    </AppShell>
  )
}

export default function SendPage() {
  const node = useRequireNode()
  if (node === 'checking') return <NodeCheckPending />
  return node === 'ready' ? <SendPageContent /> : null
}
