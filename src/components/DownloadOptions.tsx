import '~/styles/download.css'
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
  X,
} from 'lucide-react'
import {
  getReleaseAssetKey,
  isReleaseManifest,
} from '~server/src/core/releaseManifest.js'
import {
  detectDownloadPlatformKey,
  getDownloadOptionsState,
  getReleaseManifestUrl,
  isXiaomiBrowser,
  resolveDownloadAsset,
  type DownloadAsset,
  type DownloadManifest,
  type DownloadSource,
} from '~/lib/downloadOptions'
import { ModalOverlay } from '~/components/ui/ModalOverlay'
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

// 0.9.2 的 dmg 未签名，首次打开会被系统拦截；之后的版本已签名并公证，不再提示。
const UNSIGNED_MAC_VERSION = '0.9.2'

const INKBOX_XIAOMI_URL = 'https://app.mi.com/details?id=most.people'

const MOBILE_PLATFORMS = [
  {
    key: 'android',
    nameKey: 'download.platform.android.name',
    descKey: 'download.platform.android.desc',
    chooseDescKey: 'download.platform.android.chooseDesc',
    choices: [
      {
        labelKey: 'download.platform.choice.googlePlay',
        url: 'https://play.google.com/store/apps/details?id=most.box',
        primary: true,
      },
      // url 为空表示用发布清单里的 APK。
      { labelKey: 'download.platform.choice.apk', url: null, primary: true },
      {
        labelKey: 'download.platform.choice.inkboxXiaomi',
        url: INKBOX_XIAOMI_URL,
        primary: false,
      },
      {
        labelKey: 'download.platform.choice.inkboxTencent',
        url: 'https://sj.qq.com/appdetail/most.people',
        primary: false,
      },
    ],
    icon: TabletSmartphone,
  },
  {
    key: 'ios',
    nameKey: 'download.platform.ios.name',
    descKey: 'download.platform.ios.desc',
    chooseDescKey: 'download.platform.ios.chooseDesc',
    choices: [
      {
        labelKey: 'download.platform.choice.appStore',
        url: 'https://apps.apple.com/app/id6843857137',
        primary: true,
      },
      {
        labelKey: 'download.platform.choice.inkboxAppStore',
        url: 'https://apps.apple.com/cn/app/id6850996699',
        primary: false,
      },
    ],
    icon: Smartphone,
  },
] as const

type MobilePlatform = (typeof MOBILE_PLATFORMS)[number]

// 接收页只突出少数入口；网页认不出 Apple 账号的地区，iPhone 由用户自己选。
const RECEIVER_IOS_CHOICES = [
  {
    labelKey: 'cid.client.install.iosChina',
    url: 'https://apps.apple.com/cn/app/id6850996699',
  },
  {
    labelKey: 'cid.client.install.iosOther',
    url: 'https://apps.apple.com/app/id6843857137',
  },
] as const

// macOS 按芯片称呼，其他平台沿用架构名。
function getArchLabel(
  asset: DownloadAsset,
  t: ReturnType<typeof useI18n>['t']
) {
  if (asset.platform === 'macos' && asset.arch === 'arm64') {
    return t('download.platform.arch.macArm64')
  }
  if (asset.platform === 'macos' && asset.arch === 'x64') {
    return t('download.platform.arch.macX64')
  }
  if (asset.arch === 'x64') return t('download.platform.arch.x64')
  if (asset.arch === 'arm64') return t('download.platform.arch.arm64')
  return asset.arch
}

const ARCH_HINT_KEYS = {
  macos: 'download.platform.macChipHint',
  windows: 'download.platform.windowsArchHint',
  linux: 'download.platform.linuxArchHint',
} as const

function groupByPlatform(assets: DownloadAsset[]) {
  const groups = new Map<DownloadAsset['platform'], DownloadAsset[]>()
  for (const asset of assets) {
    const group = groups.get(asset.platform)
    if (group) group.push(asset)
    else groups.set(asset.platform, [asset])
  }
  return [...groups.values()]
}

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

  const {
    assets,
    androidAsset,
    currentAsset,
    currentChoices,
    otherAssets,
    hasR2Assets,
    activeSource,
  } = getDownloadOptionsState({
    manifest,
    currentKey,
    requestedSource: downloadSource,
  })

  return {
    activeSource,
    androidAsset,
    assets,
    currentAsset,
    currentChoices,
    currentKey,
    hasR2Assets,
    isDetectionReady,
    manifest,
    otherAssets,
    setDownloadSource,
    status,
  }
}

function MobileChoiceModal({
  platform,
  apkUrl,
  onClose,
}: {
  platform: MobilePlatform
  apkUrl: string
  onClose: () => void
}) {
  const { t } = useI18n()

  return (
    <ModalOverlay onClose={onClose}>
      <div className="download-arch-modal">
        <div className="modal-header">
          <h3>{t('download.platform.chooseApp')}</h3>
          <button
            type="button"
            className="btn btn-icon"
            aria-label={t('common.close')}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>
        <p>{t(platform.chooseDescKey)}</p>
        <div className="modal-actions download-store-actions">
          {platform.choices.map(choice => (
            <a
              key={choice.labelKey}
              href={choice.url ?? apkUrl}
              {...(choice.url
                ? { target: '_blank', rel: 'noopener noreferrer' }
                : {})}
              className={
                choice.primary ? 'btn btn-primary' : 'btn btn-secondary'
              }
              onClick={onClose}
            >
              {choice.url ? <ExternalLink size={16} /> : <Download size={16} />}
              {t(choice.labelKey)}
            </a>
          ))}
        </div>
      </div>
    </ModalOverlay>
  )
}

export function ReceiverDownloadOption() {
  const { t } = useI18n()
  const {
    activeSource,
    androidAsset,
    currentAsset,
    currentChoices,
    currentKey,
    status,
  } = useDownloadOptionsController()
  const [isChoosing, setIsChoosing] = useState(false)
  const mobilePlatform = MOBILE_PLATFORMS.find(
    platform => platform.key === currentKey?.split(':')[0]
  )

  if (mobilePlatform?.key === 'android' && status === 'loading') {
    return (
      <div className="cid-client-download is-loading" role="status">
        <Loader2 className="cid-spin-icon" size={18} />
        <span>{t('cid.client.install.loading')}</span>
      </div>
    )
  }

  if (mobilePlatform) {
    const apkUrl = resolveDownloadAsset(androidAsset, activeSource).url
    const preferInkbox = isXiaomiBrowser(navigator.userAgent)
    const Icon = mobilePlatform.icon

    return (
      <div className="cid-client-download">
        <div className="cid-client-download-copy">
          <Icon size={22} />
          <div>
            <strong>{t('cid.client.install.detected')}</strong>
            <span>
              {t(
                mobilePlatform.key === 'ios'
                  ? 'cid.client.install.iosDesc'
                  : preferInkbox
                    ? 'cid.client.install.inkboxDesc'
                    : 'cid.client.install.androidDesc'
              )}
            </span>
          </div>
        </div>
        <div className="cid-client-download-actions">
          {mobilePlatform.key === 'ios' ? (
            RECEIVER_IOS_CHOICES.map(choice => (
              <a
                key={choice.labelKey}
                href={choice.url}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-primary"
              >
                <ExternalLink size={16} />
                {t(choice.labelKey)}
              </a>
            ))
          ) : (
            <>
              {preferInkbox ? (
                <a
                  href={INKBOX_XIAOMI_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-primary"
                >
                  <ExternalLink size={16} />
                  {t('cid.client.install.inkboxXiaomi')}
                </a>
              ) : (
                <a href={apkUrl} className="btn btn-primary">
                  <Download size={16} />
                  {t('cid.client.install.androidAction')}
                </a>
              )}
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setIsChoosing(true)}
              >
                {t('cid.client.install.otherWays')}
              </button>
            </>
          )}
        </div>
        {isChoosing ? (
          <MobileChoiceModal
            platform={mobilePlatform}
            apkUrl={apkUrl}
            onClose={() => setIsChoosing(false)}
          />
        ) : null}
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

  if (currentChoices.length) {
    const { platform } = currentChoices[0]
    const meta = PLATFORM_META[platform]
    const Icon = meta.icon

    return (
      <div className="cid-client-download">
        <div className="cid-client-download-copy">
          <Icon size={22} />
          <div>
            <strong>
              {t('download.platform.chooseArch', { platform: meta.name })}
            </strong>
            {platform !== 'android' ? (
              <span>{t(ARCH_HINT_KEYS[platform])}</span>
            ) : null}
          </div>
        </div>
        <div className="cid-client-download-actions">
          {currentChoices.map(asset => (
            <a
              key={getReleaseAssetKey(asset)}
              href={resolveDownloadAsset(asset, activeSource).url}
              className="btn btn-primary"
            >
              <Download size={16} />
              {getArchLabel(asset, t)}
            </a>
          ))}
          <Link to="/download/" className="cid-client-other-platforms">
            {t('cid.client.install.otherPlatforms')}
          </Link>
        </div>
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
    `${meta.name} ${getArchLabel(currentAsset, t)}`,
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
        <a href={resolvedAsset.url} className="btn btn-primary">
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
    androidAsset,
    assets,
    currentAsset,
    currentChoices,
    currentKey,
    hasR2Assets,
    isDetectionReady,
    manifest,
    setDownloadSource,
    status,
  } = useDownloadOptionsController()
  const [archPlatform, setArchPlatform] = useState<
    DownloadAsset['platform'] | null
  >(null)
  const [storePlatform, setStorePlatform] = useState<MobilePlatform | null>(
    null
  )

  const showMacOpenHint = manifest?.version === UNSIGNED_MAC_VERSION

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
              <span>{getArchLabel(asset, t)}</span>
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
            {asset.platform === 'macos' && showMacOpenHint ? (
              <p>{t('download.platform.macOpenHint')}</p>
            ) : null}
          </div>
        </div>
        <div className="download-current-actions">
          <a href={getAssetDownloadUrl(asset)} className="btn btn-primary">
            <Download size={17} />
            {t('download.platform.action', { ext: meta.ext })}
          </a>
        </div>
      </article>
    )
  }

  const renderCurrentChoices = (choices: DownloadAsset[]) => {
    const { platform } = choices[0]
    const meta = PLATFORM_META[platform]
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
            </div>
            <div className="download-current-heading">
              <h3>{meta.name}</h3>
            </div>
            <p>{t(meta.descKey)}</p>
            {platform !== 'android' ? (
              <p>{t(ARCH_HINT_KEYS[platform])}</p>
            ) : null}
            {platform === 'macos' && showMacOpenHint ? (
              <p>{t('download.platform.macOpenHint')}</p>
            ) : null}
          </div>
        </div>
        <div className="download-current-actions">
          {choices.map(asset => (
            <a
              key={getReleaseAssetKey(asset)}
              href={getAssetDownloadUrl(asset)}
              className="btn btn-primary"
            >
              <Download size={17} />
              {getArchLabel(asset, t)}
            </a>
          ))}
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
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setStorePlatform(platform)}
          >
            <Download size={17} />
            {t('download.platform.chooseApp')}
          </button>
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

  const currentPlatformKey = currentKey?.split(':')[0]
  const desktopGroups = groupByPlatform(assets).filter(
    group =>
      group[0].platform !== currentPlatformKey ||
      (group.length > 1 && !currentChoices.length)
  )
  const mobileTiles = MOBILE_PLATFORMS.filter(
    platform => platform.key !== currentPlatformKey
  )
  const archChoices = archPlatform
    ? assets.filter(asset => asset.platform === archPlatform)
    : []

  const renderDesktopTile = (assets: DownloadAsset[]) => {
    const [first] = assets
    const meta = PLATFORM_META[first.platform]
    const Icon = meta.icon
    const content = (
      <>
        <span className="download-platform-icon">
          <Icon size={28} />
        </span>
        {meta.name}
      </>
    )

    if (assets.length === 1) {
      return (
        <a
          key={first.platform}
          href={getAssetDownloadUrl(first)}
          className="download-platform-tile ui-glass-surface ui-glass-surface-interactive"
        >
          {content}
        </a>
      )
    }

    return (
      <button
        key={first.platform}
        type="button"
        className="download-platform-tile ui-glass-surface ui-glass-surface-interactive"
        onClick={() => setArchPlatform(first.platform)}
      >
        {content}
      </button>
    )
  }

  const renderMobileTile = (platform: MobilePlatform) => {
    const Icon = platform.icon

    return (
      <button
        key={platform.key}
        type="button"
        className="download-platform-tile ui-glass-surface ui-glass-surface-interactive"
        onClick={() => setStorePlatform(platform)}
      >
        <span className="download-platform-icon">
          <Icon size={28} />
        </span>
        {t(platform.nameKey)}
      </button>
    )
  }

  const renderArchModal = () => {
    if (!archPlatform || !archChoices.length) return null
    const meta = PLATFORM_META[archPlatform]
    const close = () => setArchPlatform(null)

    return (
      <ModalOverlay onClose={close}>
        <div className="download-arch-modal">
          <div className="modal-header">
            <h3>
              {t('download.platform.chooseArch', { platform: meta.name })}
            </h3>
            <button
              type="button"
              className="btn btn-icon"
              aria-label={t('common.close')}
              onClick={close}
            >
              <X size={18} />
            </button>
          </div>
          <p>{t(meta.descKey)}</p>
          {archPlatform !== 'android' ? (
            <p className="download-arch-hint">
              {t(ARCH_HINT_KEYS[archPlatform])}
            </p>
          ) : null}
          {archPlatform === 'macos' && showMacOpenHint ? (
            <p className="download-arch-hint">
              {t('download.platform.macOpenHint')}
            </p>
          ) : null}
          <div className="modal-actions">
            {archChoices.map(asset => (
              <a
                key={getReleaseAssetKey(asset)}
                href={getAssetDownloadUrl(asset)}
                className="btn btn-primary"
                onClick={close}
              >
                <Download size={16} />
                {getArchLabel(asset, t)}
              </a>
            ))}
          </div>
        </div>
      </ModalOverlay>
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
      ) : currentChoices.length ? (
        <div
          className="download-current-platform"
          aria-label={t('download.platform.currentSystem')}
        >
          {renderCurrentChoices(currentChoices)}
        </div>
      ) : isDetectionReady ? (
        <div
          className="download-current-platform"
          aria-label={t('download.platform.currentSystem')}
        >
          {renderUnavailableCurrent()}
        </div>
      ) : null}

      {desktopGroups.length || mobileTiles.length ? (
        <div className="download-other-platforms">
          <p className="download-other-platforms-title">
            {t('download.platform.otherPlatforms')}
          </p>
          <div className="download-platform-tiles">
            {desktopGroups.map(group => renderDesktopTile(group))}
            {mobileTiles.map(platform => renderMobileTile(platform))}
          </div>
        </div>
      ) : null}

      {renderArchModal()}
      {storePlatform ? (
        <MobileChoiceModal
          platform={storePlatform}
          apkUrl={getAssetDownloadUrl(androidAsset)}
          onClose={() => setStorePlatform(null)}
        />
      ) : null}
    </div>
  )
}
