import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const projectDir = path.resolve(scriptDir, '..')
const defaultInfoPlistPath = path.join(
  projectDir,
  'ios',
  'MostBox',
  'Info.plist'
)
const defaultAppIconSetDir = path.join(
  projectDir,
  'ios',
  'MostBox',
  'Images.xcassets',
  'AppIcon.appiconset'
)
const appJson = JSON.parse(
  fs.readFileSync(path.join(projectDir, 'app.json'), 'utf8')
).expo

export function applyIosVersionInfo(infoPlist, version, buildNumber) {
  const releaseVersion = String(version || '').trim()
  const releaseBuildNumber = String(buildNumber || '').trim()

  if (!/^\d+\.\d+\.\d+$/.test(releaseVersion)) {
    throw new Error(`Invalid iOS release version: ${releaseVersion}`)
  }
  if (!/^[1-9]\d*$/.test(releaseBuildNumber)) {
    throw new Error(`Invalid iOS build number: ${releaseBuildNumber}`)
  }

  return replacePlistString(
    replacePlistString(infoPlist, 'CFBundleShortVersionString', releaseVersion),
    'CFBundleVersion',
    releaseBuildNumber
  )
}

export function applyIosNetworkPolicy(infoPlist, allowsArbitraryLoads) {
  const pattern = new RegExp(
    '(<key>NSAllowsArbitraryLoads</key>\\s*)<(?:true|false)\\s*/>'
  )
  if (!pattern.test(infoPlist)) {
    throw new Error('Unable to update NSAllowsArbitraryLoads in iOS Info.plist')
  }
  return infoPlist.replace(
    pattern,
    `$1<${allowsArbitraryLoads ? 'true' : 'false'}/>`
  )
}

export function applyIosMediaPermissions(infoPlist, permissions = {}) {
  let result = infoPlist
  for (const key of [
    'NSCameraUsageDescription',
    'NSPhotoLibraryUsageDescription',
    'NSMicrophoneUsageDescription',
  ]) {
    const description = permissions[key]
    if (typeof description !== 'string' || !description.trim()) continue
    const escaped = description
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
    if (result.includes(`<key>${key}</key>`)) {
      result = replacePlistString(result, key, escaped)
    } else {
      const closing = /<\/dict>(\s*<\/plist>\s*)$/
      if (!closing.test(result))
        throw new Error('Unable to add media permissions to iOS Info.plist')
      result = result.replace(
        closing,
        (_match, suffix) =>
          `  <key>${key}</key>\n  <string>${escaped}</string>\n</dict>${suffix}`
      )
    }
  }
  return result
}

export function resolveIosAppIconFilename(contents) {
  const images = Array.isArray(contents?.images) ? contents.images : []
  const icons = images.filter(
    image =>
      typeof image?.filename === 'string' &&
      image.filename.trim() &&
      image.size === '1024x1024'
  )
  const icon =
    icons.find(
      image => !Array.isArray(image.appearances) || !image.appearances.length
    ) || icons[0]
  const filename = String(icon?.filename || '').trim()
  if (!filename || path.basename(filename) !== filename) {
    throw new Error('Unable to find the iOS app icon in Contents.json')
  }
  return filename
}

// Expo 中 ios.icon 优先于顶层 icon；ios.icon 也可以是 { light, dark, tinted }。
export function resolveIosIconPath(expoConfig) {
  const iosIcon = expoConfig?.ios?.icon
  const candidates = [
    typeof iosIcon === 'string' ? iosIcon : iosIcon?.light,
    expoConfig?.icon,
  ]
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) return candidate
  }
  return './assets/icon.png'
}

export function syncIosAppIcon({ iconSource, appIconSetDir }) {
  const contentsPath = path.join(appIconSetDir, 'Contents.json')
  if (!fs.existsSync(contentsPath)) {
    throw new Error(`iOS app icon set is missing: ${contentsPath}`)
  }
  if (!fs.existsSync(iconSource)) {
    throw new Error(`iOS icon source is missing: ${iconSource}`)
  }

  const contents = JSON.parse(fs.readFileSync(contentsPath, 'utf8'))
  const targetPath = path.join(
    appIconSetDir,
    resolveIosAppIconFilename(contents)
  )
  const icon = fs.readFileSync(iconSource)
  if (fs.existsSync(targetPath) && fs.readFileSync(targetPath).equals(icon)) {
    return false
  }
  fs.writeFileSync(targetPath, icon)
  return true
}

export function syncNativeIosProject({
  version = appJson.version,
  buildNumber = appJson.ios?.buildNumber,
  infoPlistPath = defaultInfoPlistPath,
  appIconSetDir = defaultAppIconSetDir,
} = {}) {
  if (!fs.existsSync(infoPlistPath)) {
    console.log(
      '[ios] native project is absent; Expo prebuild will generate it'
    )
    return false
  }

  const infoPlist = fs.readFileSync(infoPlistPath, 'utf8')
  const versionedInfoPlist = applyIosVersionInfo(
    infoPlist,
    version,
    buildNumber
  )
  const networkInfoPlist = applyIosNetworkPolicy(
    versionedInfoPlist,
    appJson.ios?.infoPlist?.NSAppTransportSecurity?.NSAllowsArbitraryLoads ===
      true
  )
  const nextInfoPlist = applyIosMediaPermissions(
    networkInfoPlist,
    appJson.ios?.infoPlist
  )
  if (nextInfoPlist !== infoPlist) {
    fs.writeFileSync(infoPlistPath, nextInfoPlist)
  }

  const iconSource = resolveProjectAsset(resolveIosIconPath(appJson))
  syncIosAppIcon({ iconSource, appIconSetDir })

  console.log(
    `[ios] native project synced: version=${version}, buildNumber=${buildNumber}`
  )
  return true
}

function resolveProjectAsset(assetPath) {
  const value = String(assetPath || '').trim()
  if (!value) return ''
  return path.resolve(projectDir, value)
}

function replacePlistString(infoPlist, key, value) {
  const pattern = new RegExp(`(<key>${key}</key>\\s*<string>)[^<]*(</string>)`)
  if (!pattern.test(infoPlist)) {
    throw new Error(`Unable to update ${key} in iOS Info.plist`)
  }
  return infoPlist.replace(
    pattern,
    (_match, prefix, suffix) => `${prefix}${value}${suffix}`
  )
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  syncNativeIosProject()
}
