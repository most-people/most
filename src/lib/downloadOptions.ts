import {
  getInstallerReleaseAssets,
  getReleaseAssetKey,
  hasR2ReleaseAssets,
  resolveReleaseAssetDownload,
} from '~server/src/core/releaseManifest.js'

export type DownloadPlatform = 'windows' | 'macos' | 'linux' | 'android'
export type DownloadArch = 'x64' | 'arm64' | 'universal'
export type DownloadSource = 'r2' | 'github'

export type DownloadAsset = {
  platform: DownloadPlatform
  arch: DownloadArch
  kind: 'installer'
  filename: string
  size?: number
  cid?: string
  r2Url?: string
  githubUrl: string
}

export type DownloadManifest = {
  version: string
  publishedAt: string
  assets: DownloadAsset[]
}

type DownloadOptionsState = {
  assets: DownloadAsset[]
  androidAsset: DownloadAsset
  currentAsset: DownloadAsset | null
  currentChoices: DownloadAsset[]
  otherAssets: DownloadAsset[]
  hasR2Assets: boolean
  activeSource: DownloadSource
  currentDownload: {
    source: DownloadSource
    url: string
  } | null
}

type DownloadPlatformDetectionInput = {
  userAgentDataPlatform?: string
  userAgentDataMobile?: boolean
  navigatorPlatform?: string
  userAgent?: string
  maxTouchPoints?: number
}

const viteEnv = (
  import.meta as ImportMeta & {
    readonly env?: Record<string, string | undefined>
  }
).env

// 清单不可用时的回退下载页；第三方发行可在构建时用 VITE_RELEASE_FALLBACK_URL 替换。
const GITHUB_LATEST_URL =
  viteEnv?.VITE_RELEASE_FALLBACK_URL ||
  'https://github.com/most-people/most/releases/latest'

const DEFAULT_R2_PUBLIC_BASE_URL = 'https://download.most.box'

export function detectDownloadPlatformKey({
  userAgentDataPlatform = '',
  userAgentDataMobile = false,
  navigatorPlatform = '',
  userAgent = '',
  maxTouchPoints = 0,
}: DownloadPlatformDetectionInput): string | null {
  const platformHints = [userAgentDataPlatform, navigatorPlatform]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
  const userAgentHint = userAgent.toLowerCase()
  const allHints = `${platformHints} ${userAgentHint}`.trim()
  const preferredPlatform =
    userAgentDataPlatform.toLowerCase() ||
    navigatorPlatform.toLowerCase() ||
    userAgentHint
  const isArm = /aarch64|arm64|armv\d/.test(allHints)
  const arch = isArm ? 'arm64' : 'x64'
  const isIpadOs = /mac/.test(platformHints) && maxTouchPoints > 1
  const isAndroid =
    /android/.test(allHints) ||
    (userAgentDataMobile && /linux/.test(allHints)) ||
    (maxTouchPoints > 0 &&
      /linux/.test(platformHints) &&
      /aarch64|arm64|armv\d/.test(platformHints))

  if (/iphone|ipad|ipod/.test(allHints) || isIpadOs) return 'ios:universal'
  if (isAndroid) return 'android:universal'
  if (/windows|win32|win64/.test(preferredPlatform)) {
    return `windows:${arch}`
  }
  // Apple 芯片的 Mac 上浏览器也自称 Intel，没有 ARM 标识时不能当作 x64。
  if (/mac|darwin/.test(preferredPlatform)) {
    return isArm ? 'macos:arm64' : 'macos:unknown'
  }
  if (/linux/.test(preferredPlatform)) return `linux:${arch}`
  return null
}

/**
 * WeChat and QQ open links in their own browser, which usually blocks
 * installers and app links. QQ Browser itself (MQQBrowser) is a normal browser.
 */
export function isChatAppBrowser(userAgent: string) {
  return /micromessenger|\bqq\//i.test(userAgent)
}

/** Xiaomi warns about installers from the web but not about its own store. */
export function isXiaomiBrowser(userAgent: string) {
  return /xiaomi|miui|redmi/i.test(userAgent)
}

export const FALLBACK_DOWNLOAD_ASSETS: DownloadAsset[] = [
  {
    platform: 'windows',
    arch: 'x64',
    kind: 'installer',
    filename: 'GitHub Releases',
    githubUrl: GITHUB_LATEST_URL,
  },
  {
    platform: 'windows',
    arch: 'arm64',
    kind: 'installer',
    filename: 'GitHub Releases',
    githubUrl: GITHUB_LATEST_URL,
  },
  {
    platform: 'macos',
    arch: 'x64',
    kind: 'installer',
    filename: 'GitHub Releases',
    githubUrl: GITHUB_LATEST_URL,
  },
  {
    platform: 'macos',
    arch: 'arm64',
    kind: 'installer',
    filename: 'GitHub Releases',
    githubUrl: GITHUB_LATEST_URL,
  },
  {
    platform: 'linux',
    arch: 'x64',
    kind: 'installer',
    filename: 'GitHub Releases',
    githubUrl: GITHUB_LATEST_URL,
  },
  {
    platform: 'linux',
    arch: 'arm64',
    kind: 'installer',
    filename: 'GitHub Releases',
    githubUrl: GITHUB_LATEST_URL,
  },
]

export const FALLBACK_ANDROID_ASSET: DownloadAsset = {
  platform: 'android',
  arch: 'universal',
  kind: 'installer',
  filename: 'GitHub Releases',
  githubUrl: GITHUB_LATEST_URL,
}

export function getReleaseManifestUrl(env: {
  VITE_RELEASE_MANIFEST_URL?: string
  VITE_R2_PUBLIC_BASE_URL?: string
}) {
  return (
    env.VITE_RELEASE_MANIFEST_URL ||
    `${(env.VITE_R2_PUBLIC_BASE_URL || DEFAULT_R2_PUBLIC_BASE_URL).replace(
      /\/+$/,
      ''
    )}/releases/latest.json`
  )
}

export function getDownloadOptionsState({
  manifest,
  currentKey,
  requestedSource,
}: {
  manifest: DownloadManifest | null
  currentKey: string | null
  requestedSource: DownloadSource
}): DownloadOptionsState {
  const allInstallerAssets = manifest
    ? (getInstallerReleaseAssets(manifest) as DownloadAsset[])
    : []
  // APK 与应用商店一起放在安卓弹窗里，不进桌面安装包列表。
  const installerAssets = allInstallerAssets.filter(
    asset => asset.platform !== 'android'
  )
  const androidAsset =
    allInstallerAssets.find(asset => asset.platform === 'android') ||
    FALLBACK_ANDROID_ASSET
  const assets = installerAssets.length
    ? installerAssets
    : FALLBACK_DOWNLOAD_ASSETS
  const hasR2Assets = hasR2ReleaseAssets(assets)
  const activeSource = requestedSource === 'r2' && hasR2Assets ? 'r2' : 'github'
  const currentAsset =
    assets.find(asset => getReleaseAssetKey(asset) === currentKey) || null
  // 认出系统但认不准芯片时，列出该系统的安装包让用户自己选。
  const [currentPlatform, currentArch] = currentKey?.split(':') ?? []
  const currentChoices =
    currentArch === 'unknown'
      ? assets
          .filter(asset => asset.platform === currentPlatform)
          .sort((a, b) => a.arch.localeCompare(b.arch))
      : []
  const otherAssets = currentAsset
    ? assets.filter(asset => getReleaseAssetKey(asset) !== currentKey)
    : assets
  const currentDownload = currentAsset
    ? (resolveReleaseAssetDownload(currentAsset, activeSource) as {
        source: DownloadSource
        url: string
      })
    : null

  return {
    assets,
    androidAsset,
    currentAsset,
    currentChoices,
    otherAssets,
    hasR2Assets,
    activeSource,
    currentDownload,
  }
}

export function resolveDownloadAsset(
  asset: DownloadAsset,
  activeSource: DownloadSource
) {
  return resolveReleaseAssetDownload(asset, activeSource) as {
    source: DownloadSource
    url: string
  }
}
