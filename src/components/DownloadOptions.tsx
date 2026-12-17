import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import {
  Apple,
  CheckCircle2,
  CircleHelp,
  Cloud,
  Code,
  Download,
  ExternalLink,
  Laptop,
  Loader2,
  Monitor,
  Smartphone,
  TabletSmartphone,
} from 'lucide-react'
import {
  getReleaseAssetKey,
  isReleaseManifest,
} from '~server/src/core/releaseManifest.js'
import {
  detectDownloadPlatformKey,
  getDownloadOptionsState,
  getReleaseManifestUrl,
  resolveDownloadAsset,
  type DownloadAsset,
  type DownloadManifest,
  type DownloadSource,
} from '~/lib/downloadOptions'
import { formatMegabytes } from '~/lib/format'
import { useI18n } from '~/lib/i18n'

type DownloadStatus = 'loading' | 'ready' | 'fallback'

const viteEnv = (
  import.meta as ImportMeta & {
    readonly env?: Record<string, string | undefined>
  }
).env

const RELEASE_MANIFEST_URL = getReleaseManifestUrl({
  VITE_RELEASE_MANIFEST_URL: viteEnv?.VITE_RELEASE_MANIFEST_URL,
  VITE_R2_PUBLIC_BASE_URL: viteEnv?.VITE_R2_PUBLIC_BASE_URL,
})

const PLATFORM_META = {
  windows: {
    name: 'Windows',
    ext: '.exe',
    descKey: 'download.platform.windows.desc',
    icon: Monitor,
  },
  macos: {
    name: 'macOS',
    ext: '.dmg',
    descKey: 'download.platform.macos.desc',
    icon: Apple,
  },
  linux: {
    name: 'Linux',
    ext: '.AppImage',
    descKey: 'download.platform.linux.desc',
    icon: Laptop,
  },
  android: {
    name: 'Android',
    ext: '.apk',
    descKey: 'download.platform.android.desc',
    icon: TabletSmartphone,
  },
} as const

const MOBILE_PLATFORMS = [
  {
    key: 'android',
    nameKey: 'download.platform.android.name',
    descKey: 'download.platform.android.desc',
    store: 'Google Play',
    storeUrl: 'https://play.google.com/store/apps/details?id=most.box',
    icon: TabletSmartphone,
  },
  {
    key: 'ios',
    nameKey: 'download.platform.ios.name',
    descKey: 'download.platform.ios.desc',
    store: 'App Store',
    storeUrl: 'https://apps.apple.com/app/id6843857137',
    icon: Smartphone,
  },
] as const

type MobilePlatform = (typeof MOBILE_PLATFORMS)[number]

function detectCurrentKey() {
  if (typeof navigator === 'undefined') return null

  const navigatorWithData = navigator as Navigator & {
    userAgentData?: { platform?: string; mobile?: boolean }
  }

  return detectDownloadPlatformKey({
    userAgentDataPlatform: navigatorWithData.userAgentData?.platform,
    userAgentDataMobile: navigatorWithData.userAgentData?.mobile,
    navigatorPlatform: navigator.platform,
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints,
  })
}

function useDownloadOptionsController() {
  const [manifest, setManifest] = useState<DownloadManifest | null>(null)
  const [status, setStatus] = useState<DownloadStatus>(
    RELEASE_MANIFEST_URL ? 'loading' : 'fallback'
  )
  const [currentKey, setCurrentKey] = useState<string | null>(null)
  const [isDetectionReady, setIsDetectionReady] = useState(false)
  const [downloadSource, setDownloadSource] = useState<DownloadSource>('r2')

  useEffect(() => {
    setCurrentKey(detectCurrentKey())
    setIsDetectionReady(true)
  }, [])

  useEffect(() => {
    if (!RELEASE_MANIFEST_URL) return

    const controller = new AbortController()

    fetch(RELEASE_MANIFEST_URL, {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(response => {
        if (!response.ok) {
          throw new Error(`Manifest request failed: ${response.status}`)
        }
        return response.json()
      })
      .then(data => {
        if (!isReleaseManifest(data)) {
          throw new Error('Invalid download manifest')
        }
        setManifest(data as DownloadManifest)
        setStatus('ready')
      })
      .catch(error => {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return
        }
        setManifest(null)
        setStatus('fallback')
      })

    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (status === 'fallback') {
      setDownloadSource('github')
    }
  }, [status])

  const { currentAsset, otherAssets, hasR2Assets, activeSource } =
    getDownloadOptionsState({
      manifest,
      currentKey,
      requestedSource: downloadSource,
    })

  return {
    activeSource,
    currentAsset,
    currentKey,
    hasR2Assets,
    isDetectionReady,
    manifest,
    otherAssets,
    setDownloadSource,
    status,
  }
}

export function ReceiverDownloadOption() {
  const { t } = useI18n()
  const { activeSource, currentAsset, currentKey, status } =
    useDownloadOptionsController()
  const mobilePlatform = MOBILE_PLATFORMS.find(
    platform => platform.key === currentKey?.split(':')[0]
  )

  if (mobilePlatform) {
    const Icon = mobilePlatform.icon

    return (
      <div className="cid-client-download">
        <div className="cid-client-download-copy">
          <Icon size={22} />
          <div>
            <strong>{t('cid.client.install.detected')}</strong>
            <span>{t(mobilePlatform.descKey)}</span>
          </div>
        </div>
        <div className="cid-client-download-actions">
          <a
            href={mobilePlatform.storeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-secondary"
          >
            <ExternalLink size={16} />
            {t('download.platform.storeAction', {
              store: mobilePlatform.store,
            })}
          </a>
          <Link to="/download/" className="cid-client-other-platforms">
            {t('cid.client.install.otherPlatforms')}
          </Link>
        </div>
      </div>
    )
  }

  if (status === 'loading') {
    return (
      <div className="cid-client-download is-loading" role="status">
        <Loader2 className="cid-spin-icon" size={18} />
        <span>{t('cid.client.install.loading')}</span>
      </div>
    )
  }

  if (!currentAsset) {
    return (
      <div className="cid-client-download is-unsupported">
        <div className="cid-client-download-copy">
          <Smartphone size={20} />
          <div>
            <strong>{t('cid.client.install.unsupportedTitle')}</strong>
            <span>{t('cid.client.install.unsupportedDesc')}</span>
          </div>
        </div>
        <Link to="/download/" className="btn btn-secondary">
          {t('cid.client.install.otherPlatforms')}
        </Link>
      </div>
    )
  }

  const meta = PLATFORM_META[currentAsset.platform]
  const Icon = meta.icon
  const resolvedAsset = resolveDownloadAsset(currentAsset, activeSource)
  const details = [
    `${meta.name} ${currentAsset.arch}`,
    currentAsset.size ? formatMegabytes(currentAsset.size) : null,
    resolvedAsset.source === 'r2'
      ? t('download.source.r2Mirror')
      : 'GitHub Releases',
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <div className="cid-client-download">
      <div className="cid-client-download-copy">
        <Icon size={22} />
        <div>
          <strong>{t('cid.client.install.detected')}</strong>
          <span>{details}</span>
        </div>
      </div>
      <div className="cid-client-download-actions">
        <a href={resolvedAsset.url} className="btn btn-secondary">
          <Download size={16} />
          {t('cid.client.install.action', { platform: meta.name })}
        </a>
        <Link to="/download/" className="cid-client-other-platforms">
          {t('cid.client.install.otherPlatforms')}
        </Link>
      </div>
    </div>
  )
}

export default function DownloadOptions() {
  const { t } = useI18n()
  const {
    activeSource,
    currentAsset,
    currentKey,
    hasR2Assets,
    isDetectionReady,
    manifest,
    otherAssets,
    setDownloadSource,
    status,
  } = useDownloadOptionsController()

  const getAssetSourceLabel = (asset: DownloadAsset) =>
    resolveDownloadAsset(asset, activeSource).source === 'r2'
      ? t('download.source.r2Mirror')
      : 'GitHub Releases'

  const getAssetDownloadUrl = (asset: DownloadAsset) =>
    resolveDownloadAsset(asset, activeSource).url

  const renderCurrentAsset = (asset: DownloadAsset) => {
    const meta = PLATFORM_META[asset.platform]
    const Icon = meta.icon

    return (
      <article className="download-current-card">
        <div className="download-current-main">
          <div className="download-current-icon">
            <Icon size={34} />
          </div>
          <div className="download-current-copy">
            <div className="download-current-labels">
              <span className="download-current-kicker">
                <CheckCircle2 size={14} />
                {t('download.platform.currentSystem')}
              </span>
              <span className="download-current-recommended">
                {t('download.platform.recommended')}
              </span>
            </div>
            <div className="download-current-heading">
              <h3>{meta.name}</h3>
              <span>{asset.arch}</span>
            </div>
            <p>{t(meta.descKey)}</p>
            <dl className="download-current-meta">
              <div>
                <dt>{t('download.platform.source')}</dt>
                <dd>{getAssetSourceLabel(asset)}</dd>
              </div>
              {asset.size ? (
                <div>
                  <dt>{t('download.platform.size')}</dt>
                  <dd>{formatMegabytes(asset.size)}</dd>
                </div>
              ) : null}
              {asset.cid ? (
                <div>
                  <dt>CID</dt>
                  <dd>{asset.cid.slice(0, 12)}</dd>
                </div>
              ) : null}
            </dl>
          </div>
        </div>
        <div className="download-current-actions">
          <span>{t('download.platform.matchedSystem')}</span>
          <a href={getAssetDownloadUrl(asset)} className="btn btn-primary">
            <Download size={17} />
            {t('download.platform.action', { ext: meta.ext })}
          </a>
          <p>{getAssetSourceLabel(asset)}</p>
        </div>
      </article>
    )
  }

  const renderCurrentMobile = (platform: MobilePlatform) => {
    const Icon = platform.icon

    return (
      <article className="download-current-card">
        <div className="download-current-main">
          <div className="download-current-icon">
            <Icon size={34} />
          </div>
          <div className="download-current-copy">
            <div className="download-current-labels">
              <span className="download-current-kicker">
                <CheckCircle2 size={14} />
                {t('download.platform.currentSystem')}
              </span>
              <span className="download-current-recommended">
                {t('download.platform.recommended')}
              </span>
            </div>
            <div className="download-current-heading">
              <h3>{t(platform.nameKey)}</h3>
            </div>
            <p>{t(platform.descKey)}</p>
          </div>
        </div>
        <div className="download-current-actions">
          <span>{t('download.platform.matchedSystem')}</span>
          <a
            href={platform.storeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-primary"
          >
            <ExternalLink size={17} />
            {t('download.platform.storeAction', { store: platform.store })}
          </a>
          <p>{platform.store}</p>
        </div>
      </article>
    )
  }

  const renderUnavailableCurrent = () => {
    const platformKey = currentKey?.split(':')[0]
    const mobilePlatform = MOBILE_PLATFORMS.find(
      platform => platform.key === platformKey
    )
    if (mobilePlatform) return renderCurrentMobile(mobilePlatform)

    const detectedPlatform = currentKey
      ? PLATFORM_META[platformKey as keyof typeof PLATFORM_META]
      : null
    const Icon = detectedPlatform?.icon || CircleHelp
    const title = detectedPlatform
      ? detectedPlatform.name
      : t('download.platform.unavailable')
    const description = detectedPlatform
      ? t('download.platform.unavailableDesc')
      : t('download.platform.unmatchedDesc')
    const statusLabel = t('download.platform.unavailable')

    return (
      <article className="download-current-card is-unavailable">
        <div className="download-current-main">
          <div className="download-current-icon">
            <Icon size={34} />
          </div>
          <div className="download-current-copy">
            <div className="download-current-labels">
              <span className="download-current-kicker">
                <CheckCircle2 size={14} />
                {t('download.platform.currentSystem')}
              </span>
              <span className="download-current-recommended">
                {statusLabel}
              </span>
            </div>
            <div className="download-current-heading">
              <h3>{title}</h3>
            </div>
            <p>{description}</p>
          </div>
        </div>
        <div className="download-current-actions">
          <span>{statusLabel}</span>
        </div>
      </article>
    )
  }

  const renderAssetCard = (asset: DownloadAsset) => {
    const meta = PLATFORM_META[asset.platform]
    const Icon = meta.icon
    const key = getReleaseAssetKey(asset)
    const isCurrent = key === currentKey

    return (
      <article
        key={key}
        className={[
          'download-platform-card',
          'ui-glass-surface',
          'ui-glass-surface-interactive',
          isCurrent ? 'is-recommended' : '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <div className="download-platform-icon">
          <Icon size={32} />
        </div>
        <div className="download-platform-content">
          <div className="download-platform-heading">
            <h3>{meta.name}</h3>
            <span>{asset.arch}</span>
          </div>
          <p>{t(meta.descKey)}</p>
          <dl className="download-platform-meta">
            <div>
              <dt>{t('download.platform.source')}</dt>
              <dd>{getAssetSourceLabel(asset)}</dd>
            </div>
            {asset.size ? (
              <div>
                <dt>{t('download.platform.size')}</dt>
                <dd>{formatMegabytes(asset.size)}</dd>
              </div>
            ) : null}
            {asset.cid ? (
              <div>
                <dt>CID</dt>
                <dd>{asset.cid.slice(0, 12)}</dd>
              </div>
            ) : null}
          </dl>
          <div className="download-platform-actions">
            <a href={getAssetDownloadUrl(asset)} className="btn btn-primary">
              <Download size={16} />
              {t('download.platform.action', { ext: meta.ext })}
            </a>
          </div>
        </div>
        {isCurrent ? (
          <span className="download-recommended-badge">
            {t('download.platform.current')}
          </span>
        ) : null}
      </article>
    )
  }

  const renderMobileCard = (platform: MobilePlatform) => {
    const Icon = platform.icon
    const isCurrent = currentKey?.split(':')[0] === platform.key

    return (
      <article
        key={platform.key}
        className={[
          'download-platform-card',
          'ui-glass-surface',
          'ui-glass-surface-interactive',
          isCurrent ? 'is-recommended' : '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <div className="download-platform-icon">
          <Icon size={32} />
        </div>
        <div className="download-platform-content">
          <div className="download-platform-heading">
            <h3>{t(platform.nameKey)}</h3>
            <span>{platform.store}</span>
          </div>
          <p>{t(platform.descKey)}</p>
          <div className="download-platform-actions">
            <a
              href={platform.storeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-primary"
            >
              <ExternalLink size={16} />
              {t('download.platform.storeAction', { store: platform.store })}
            </a>
          </div>
        </div>
        {isCurrent ? (
          <span className="download-recommended-badge">
            {t('download.platform.current')}
          </span>
        ) : null}
      </article>
    )
  }

  return (
    <div className="download-options">
      <div
        className="ui-segmented-control download-source-tabs"
        role="tablist"
        aria-label={t('download.source.label')}
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeSource === 'r2'}
          disabled={!hasR2Assets}
          className={
            activeSource === 'r2'
              ? 'ui-segmented-option download-source-tab is-active'
              : 'ui-segmented-option download-source-tab'
          }
          onClick={() => setDownloadSource('r2')}
        >
          <Cloud size={15} />
          Cloudflare R2
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeSource === 'github'}
          className={
            activeSource === 'github'
              ? 'ui-segmented-option download-source-tab is-active'
              : 'ui-segmented-option download-source-tab'
          }
          onClick={() => setDownloadSource('github')}
        >
          <Code size={15} />
          GitHub Releases
        </button>
      </div>

      <p className="download-source-note">
        {status === 'loading'
          ? t('download.source.loading')
          : status === 'ready' && manifest
            ? t('download.source.ready', { version: manifest.version })
            : t('download.source.fallback')}
      </p>

      {currentAsset ? (
        <div
          className="download-current-platform"
          aria-label={t('download.platform.currentSystem')}
        >
          {renderCurrentAsset(currentAsset)}
        </div>
      ) : isDetectionReady ? (
        <div
          className="download-current-platform"
          aria-label={t('download.platform.currentSystem')}
        >
          {renderUnavailableCurrent()}
        </div>
      ) : null}

      {otherAssets.length ? (
        <div className="download-other-platforms">
          <p className="download-other-platforms-title">
            {t('download.platform.otherPlatforms')}
          </p>
          <div className="download-platform-grid">
            {otherAssets.map(asset => renderAssetCard(asset))}
          </div>
          <div className="download-mobile">
            <p className="download-mobile-title">
              {t('download.platform.mobilePlatforms')}
            </p>
            <div className="download-platform-grid">
              {MOBILE_PLATFORMS.map(platform => renderMobileCard(platform))}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
