import type React from 'react'
import { Link } from '@tanstack/react-router'
import {
  ArrowUpRight,
  Download,
  FolderOpen,
  HardDrive,
  Link2,
  MessagesSquare,
  Server,
  UserRoundSearch,
  Wallet,
} from 'lucide-react'
import { useIsDesktopClient } from '~/hooks'
import { useAppStore } from '~/stores/useAppStore'
import { useI18n, type MessageKey } from '~/lib/i18n'

type InternalRoutePath =
  '/send/' | '/file/' | '/chat/' | '/strangers/' | '/web3/'

interface FeatureDef {
  id: string
  titleKey: MessageKey
  descKey: MessageKey
  icon: React.ReactNode
  path: InternalRoutePath
}

const features: FeatureDef[] = [
  {
    id: 'pair',
    titleKey: 'portal.feature.pair.title',
    descKey: 'portal.feature.pair.desc',
    icon: <Link2 size={28} />,
    path: '/send/',
  },
  {
    id: 'app',
    titleKey: 'portal.feature.app.title',
    descKey: 'portal.feature.app.desc',
    icon: <FolderOpen size={28} />,
    path: '/file/',
  },
  {
    id: 'chat',
    titleKey: 'portal.feature.chat.title',
    descKey: 'portal.feature.chat.desc',
    icon: <MessagesSquare size={28} />,
    path: '/chat/',
  },
  {
    id: 'strangers',
    titleKey: 'portal.feature.strangers.title',
    descKey: 'portal.feature.strangers.desc',
    icon: <UserRoundSearch size={28} />,
    path: '/strangers/',
  },
  {
    id: 'web3',
    titleKey: 'portal.feature.web3.title',
    descKey: 'portal.feature.web3.desc',
    icon: <Wallet size={28} />,
    path: '/web3/',
  },
]

const featureOrder = ['pair', 'chat', 'app', 'strangers', 'web3']

type PortalBackendStatus = 'checking' | 'connected' | 'disconnected'

function getPortalBackendStatus(hasBackend: boolean | null) {
  if (hasBackend === true) return 'connected'
  if (hasBackend === false) return 'disconnected'
  return 'checking'
}

export default function FeaturePortal() {
  const hasBackend = useAppStore(s => s.hasBackend)
  const { t } = useI18n()
  const isDesktopClient = useIsDesktopClient()
  const orderedFeatures = featureOrder
    .map(id => features.find(f => f.id === id))
    .filter((feature): feature is FeatureDef => Boolean(feature))
  const backendStatus: PortalBackendStatus = getPortalBackendStatus(hasBackend)
  const backendStatusLabel =
    backendStatus === 'connected'
      ? t('common.status.connected')
      : backendStatus === 'disconnected'
        ? t('common.status.needsConnection')
        : t('common.status.checking')

  return (
    <div className="portal-page">
      <section className="portal-hero">
        <div className="mkt-container portal-hero-inner">
          <div className="portal-hero-copy">
            <div className="portal-hero-rule" aria-hidden="true" />
            <div className="portal-hero-kicker-row">
              <p className="portal-hero-kicker">{t('portal.hero.kicker')}</p>
              {backendStatus === 'disconnected' ? (
                <Link
                  to="/connect/"
                  className={`portal-node-status ${backendStatus}`}
                >
                  <span className={`status-dot ${backendStatus}`} />
                  {backendStatusLabel}
                </Link>
              ) : (
                <span
                  className={`portal-node-status ${backendStatus}`}
                  aria-live="polite"
                >
                  <span className={`status-dot ${backendStatus}`} />
                  {backendStatusLabel}
                </span>
              )}
            </div>
            <h1 className="portal-hero-title">{t('common.brand')}</h1>
            <p className="portal-hero-subtitle">{t('portal.hero.subtitle')}</p>
            <div className="portal-hero-actions">
              {!isDesktopClient && (
                <Link to="/download/" className="btn btn-primary">
                  <Download size={16} />
                  {t('nav.downloadClient')}
                </Link>
              )}
              <Link to="/connect/" className="btn btn-secondary">
                <Server size={16} />
                {t('portal.webConnectNode')}
              </Link>
              <Link to="/admin/" className="btn btn-secondary">
                <HardDrive size={16} />
                {t('portal.nodeAdmin')}
              </Link>
            </div>
          </div>

          <div className="portal-feature-grid">
            {orderedFeatures.map(f => (
              <Link
                key={f.id}
                to={f.path}
                className={`portal-feature-card ui-glass-surface ui-glass-surface-subtle ui-glass-surface-interactive ${f.id}`}
              >
                <div className="portal-feature-card-head">
                  <div className="portal-feature-card-title">
                    <span className="portal-feature-card-icon">{f.icon}</span>
                    <h2>{t(f.titleKey)}</h2>
                  </div>
                  <span className="portal-feature-card-arrow">
                    <ArrowUpRight size={16} />
                  </span>
                </div>
                <p>{t(f.descKey)}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>
    </div>
  )
}
