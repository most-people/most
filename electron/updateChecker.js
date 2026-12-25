import {
  getInstallerReleaseAssets,
  isReleaseManifest,
  resolveReleaseAssetDownload,
} from '../server/src/core/releaseManifest.js'
import { RELEASE_PUBLIC_KEYS } from './releaseKeys.js'
import { verifyManifestSignature } from './releaseSignature.js'
import { isAllowedExternalHost } from './security.js'

const DEFAULT_RELEASE_MANIFEST_URL =
  'https://download.most.box/releases/latest.json'

const DEFAULT_RELEASE_DOWNLOAD_HOSTS = ['download.most.box']

// github.com 上只信任本项目 Releases 路径，避免清单指向任意仓库的文件。
const GITHUB_RELEASE_PATH_PREFIX = '/most-people/most/releases/'

const PLATFORM_BY_PROCESS = {
  darwin: 'macos',
  linux: 'linux',
  win32: 'windows',
}

export function getReleaseManifestUrl(env = process.env) {
  return env.MOSTBOX_RELEASE_MANIFEST_URL || DEFAULT_RELEASE_MANIFEST_URL
}

// The detached signature sits next to the manifest (docs/release-signing.md).
export function getReleaseSignatureUrl(manifestUrl) {
  return `${manifestUrl}.sig`
}

// Parses the manifest only when its exact bytes carry a valid signature.
export function parseSignedManifest(
  manifestBytes,
  signature,
  publicKeys = RELEASE_PUBLIC_KEYS
) {
  if (!verifyManifestSignature(manifestBytes, signature, publicKeys)) {
    return null
  }
  try {
    return JSON.parse(Buffer.from(manifestBytes).toString('utf8'))
  } catch {
    return null
  }
}

/** True when running from the Microsoft Store (AppX/MSIX) package. */
export function isStoreBuild(currentProcess = process) {
  return currentProcess.windowsStore === true
}

export function getCurrentPlatform(processPlatform = process.platform) {
  return PLATFORM_BY_PROCESS[processPlatform] || null
}

export function getCurrentArch(processArch = process.arch) {
  if (processArch === 'x64' || processArch === 'arm64') return processArch
  return null
}

function parseVersion(version) {
  if (typeof version !== 'string') return null

  const match = version.trim().match(/^v?(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/)
  if (!match) return null

  return match.slice(1).map(part => Number(part))
}

export function isNewerVersion(candidateVersion, currentVersion) {
  const candidate = parseVersion(candidateVersion)
  const current = parseVersion(currentVersion)

  if (!candidate || !current) return false

  for (let index = 0; index < candidate.length; index += 1) {
    if (candidate[index] > current[index]) return true
    if (candidate[index] < current[index]) return false
  }

  return false
}

export function findUpdateAsset(manifest, platform, arch) {
  return (
    getInstallerReleaseAssets(manifest).find(
      asset => asset.platform === platform && asset.arch === arch
    ) || null
  )
}

export function isSafeReleaseDownloadUrl(
  value,
  manifestUrl = DEFAULT_RELEASE_MANIFEST_URL
) {
  const allowedHosts = new Set(DEFAULT_RELEASE_DOWNLOAD_HOSTS)
  try {
    allowedHosts.add(new URL(manifestUrl).hostname.toLowerCase())
  } catch {}
  if (isAllowedExternalHost(value, allowedHosts)) return true
  if (!isAllowedExternalHost(value, new Set(['github.com']))) return false
  return new URL(value).pathname.startsWith(GITHUB_RELEASE_PATH_PREFIX)
}

export function formatBytes(size) {
  if (!Number.isFinite(size) || size <= 0) return ''

  const mb = size / 1024 / 1024
  return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`
}

export function getAvailableUpdate(manifest, options = {}) {
  const currentVersion = options.currentVersion
  const platform = options.platform
  const arch = options.arch

  if (
    !isReleaseManifest(manifest) ||
    !isNewerVersion(manifest.version, currentVersion)
  ) {
    return null
  }

  const asset = findUpdateAsset(manifest, platform, arch)
  if (!asset) return null

  const { url: downloadUrl } = resolveReleaseAssetDownload(asset, 'r2')
  if (
    !downloadUrl ||
    !isSafeReleaseDownloadUrl(downloadUrl, options.manifestUrl)
  ) {
    return null
  }

  return {
    version: manifest.version,
    asset,
    downloadUrl,
  }
}
