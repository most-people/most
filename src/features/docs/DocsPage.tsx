import '~/styles/docs.css'

import { lazy, Suspense } from 'react'
import { ClientOnly, Link } from '@tanstack/react-router'
import { BookOpen, LockKeyhole, TriangleAlert } from 'lucide-react'

import { MarketingHeader } from '~/components/MarketingHeader'
import { MarketingLayout } from '~/components/MarketingLayout'
import { useI18n, type MessageKey } from '~/lib/i18n'

const OpenApiReference = lazy(() => import('./OpenApiReference'))

const OPENAPI_TOC = [
  ['openapi-overview', 'docs.openapi.title'],
  ['api-reference', 'docs.tabs.openapi'],
] as const satisfies ReadonlyArray<readonly [string, MessageKey]>

function DocsPage() {
  const { t } = useI18n()

  return (
    <MarketingLayout header={<MarketingHeader />}>
      <div className="docs-page">
        <DocsHeader
          title={t('docs.hero.title')}
          description={t('docs.hero.desc')}
        />
        <div className="docs-container docs-shell">
          <aside className="docs-toc" aria-label={t('docs.toc.label')}>
            <strong>{t('docs.toc.label')}</strong>
            <nav>
              {OPENAPI_TOC.map(([id, labelKey]) => (
                <a key={id} href={`#${id}`}>
                  {t(labelKey)}
                </a>
              ))}
            </nav>
          </aside>
          <main className="docs-content">
            <OpenApiGuide />
          </main>
        </div>
      </div>
    </MarketingLayout>
  )
}

function DocsHeader({
  title,
  description,
}: Readonly<{ title: string; description: string }>) {
  const { t } = useI18n()

  return (
    <header className="docs-header">
      <div className="docs-container docs-header-inner">
        <div className="docs-heading">
          <Link to="/docs/" className="docs-kicker">
            <BookOpen size={15} />
            {t('docs.hero.kicker')}
          </Link>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
      </div>
    </header>
  )
}

function OpenApiGuide() {
  const { t } = useI18n()

  return (
    <article className="docs-article docs-openapi-article">
      <DocsSection id="openapi-overview" title={t('docs.openapi.title')}>
        <p>{t('docs.openapi.desc')}</p>
        <div className="docs-api-notes">
          <div>
            <LockKeyhole size={18} />
            <div>
              <strong>{t('docs.openapi.auth.title')}</strong>
              <p>{t('docs.openapi.auth.signature')}</p>
              <p>{t('docs.openapi.auth.invite')}</p>
            </div>
          </div>
          <div className="docs-api-warning">
            <TriangleAlert size={18} />
            <p>{t('docs.openapi.warning')}</p>
          </div>
        </div>
      </DocsSection>
      <section id="api-reference" className="docs-api-reference-section">
        <ClientOnly fallback={<ApiLoading />}>
          <Suspense fallback={<ApiLoading />}>
            <OpenApiReference />
          </Suspense>
        </ClientOnly>
      </section>
    </article>
  )
}

function ApiLoading() {
  const { t } = useI18n()
  return <div className="docs-api-loading">{t('docs.openapi.loading')}</div>
}

function DocsSection({
  id,
  title,
  children,
}: Readonly<{
  id: string
  title: string
  children: React.ReactNode
}>) {
  return (
    <section id={id} className="docs-section">
      <h2>{title}</h2>
      {children}
    </section>
  )
}

export default DocsPage
