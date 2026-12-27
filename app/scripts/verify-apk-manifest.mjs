import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Store review (e.g. Xiaomi privacy check 2.2.6) rejects packages whose
// components can be woken by boot, reboot or package-replaced broadcasts.
// Profiles that drop the notification module must not ship such components.
export const AUTO_START_ACTIONS = new Set([
  'android.intent.action.BOOT_COMPLETED',
  'android.intent.action.LOCKED_BOOT_COMPLETED',
  'android.intent.action.REBOOT',
  'android.intent.action.QUICKBOOT_POWERON',
  'com.htc.intent.action.QUICKBOOT_POWERON',
  'android.intent.action.MY_PACKAGE_REPLACED',
])

export const PUSH_COMPONENT_PATTERN =
  /^(expo\.modules\.notifications\.|com\.google\.firebase\.(messaging|iid)\.)/

const COMPONENT_TAGS = new Set([
  'activity',
  'activity-alias',
  'receiver',
  'service',
  'provider',
])

// Parses `aapt dump xmltree <apk> AndroidManifest.xml` output into components
// with the intent-filter actions declared under each of them.
export function parseManifestComponents(xmltree) {
  const components = []
  const stack = []

  for (const line of String(xmltree).split(/\r?\n/)) {
    const element = line.match(/^(\s*)E: ([\w-]+)/)
    if (element) {
      const depth = element[1].length
      while (stack.length && stack[stack.length - 1].depth >= depth) stack.pop()
      const node = { depth, tag: element[2], name: null }
      if (COMPONENT_TAGS.has(node.tag)) {
        node.component = { type: node.tag, name: null, actions: [] }
        components.push(node.component)
      }
      stack.push(node)
      continue
    }

    const attribute = line.match(/^\s*A: android:name\([^)]*\)="([^"]*)"/)
    if (!attribute || stack.length === 0) continue
    const node = stack[stack.length - 1]
    node.name = attribute[1]
    if (node.component) {
      node.component.name = attribute[1]
    } else if (node.tag === 'action') {
      const owner = [...stack].reverse().find(entry => entry.component)
      owner?.component.actions.push(attribute[1])
    }
  }

  return components
}

export function findAutoStartViolations(xmltree) {
  const violations = []
  for (const component of parseManifestComponents(xmltree)) {
    const actions = component.actions.filter(action =>
      AUTO_START_ACTIONS.has(action)
    )
    if (actions.length > 0) {
      violations.push(
        `${component.type} ${component.name} (${actions.join(', ')})`
      )
    } else if (component.name && PUSH_COMPONENT_PATTERN.test(component.name)) {
      violations.push(`${component.type} ${component.name} (push component)`)
    }
  }
  return violations
}

export function verifyNoAutoStartComponents(xmltree) {
  const violations = findAutoStartViolations(xmltree)
  if (violations.length > 0) {
    throw new Error(
      `APK declares auto-start or push components that store privacy checks reject:\n  - ${violations.join('\n  - ')}`
    )
  }
}

// Permissions that native modules declare in their own manifests. A profile
// that excludes the module must not end up with the permission anyway.
export const PERMISSIONS_BY_EXCLUDED_PACKAGE = {
  'expo-audio': [
    'android.permission.MODIFY_AUDIO_SETTINGS',
    'android.permission.RECORD_AUDIO',
  ],
  'most-voice-call': [
    'android.permission.FOREGROUND_SERVICE_MICROPHONE',
    'android.permission.MODIFY_AUDIO_SETTINGS',
  ],
  'most-background': [
    'android.permission.FOREGROUND_SERVICE',
    'android.permission.FOREGROUND_SERVICE_DATA_SYNC',
  ],
}

// Merged in by react-native-webrtc; sync-native-android.mjs removes it.
export function verifyNoScreenCapture(xmltree) {
  const service = parseManifestComponents(xmltree).find(component =>
    component.name?.endsWith('.MediaProjectionService')
  )
  if (service)
    throw new Error(`APK declares a screen capture service: ${service.name}`)
}

export function parseUsesPermissions(xmltree) {
  const permissions = []
  let inUsesPermission = false
  for (const line of String(xmltree).split(/\r?\n/)) {
    const element = line.match(/^\s*E: ([\w-]+)/)
    if (element) {
      inUsesPermission = element[1] === 'uses-permission'
      continue
    }
    if (!inUsesPermission) continue
    const attribute = line.match(/^\s*A: android:name\([^)]*\)="([^"]*)"/)
    if (attribute) {
      permissions.push(attribute[1])
      inUsesPermission = false
    }
  }
  return permissions
}

export function verifyExcludedPackagePermissions(xmltree, excludedPackages) {
  const declared = new Set(parseUsesPermissions(xmltree))
  const violations = excludedPackages.flatMap(pkg =>
    (PERMISSIONS_BY_EXCLUDED_PACKAGE[pkg] || [])
      .filter(permission => declared.has(permission))
      .map(permission => `${permission} (${pkg} is excluded)`)
  )
  if (violations.length > 0) {
    throw new Error(
      `APK declares permissions of excluded modules:\n  - ${violations.join('\n  - ')}`
    )
  }
}

// The opposite mistake: a module is linked but its permission was stripped,
// so for example calls run without the loudspeaker.
export function verifyLinkedPackagePermissions(xmltree, excludedPackages) {
  const declared = new Set(parseUsesPermissions(xmltree))
  const missing = Object.entries(PERMISSIONS_BY_EXCLUDED_PACKAGE)
    .filter(([pkg]) => !excludedPackages.includes(pkg))
    .flatMap(([pkg, permissions]) =>
      permissions
        .filter(permission => !declared.has(permission))
        .map(permission => `${permission} (needed by ${pkg})`)
    )
  if (missing.length > 0) {
    throw new Error(
      `APK lacks permissions of linked modules:\n  - ${missing.join('\n  - ')}`
    )
  }
}

export function resolveAapt() {
  const executable = process.platform === 'win32' ? 'aapt.exe' : 'aapt'
  const sdkRoots = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    process.platform === 'win32' && process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk')
      : null,
  ].filter(Boolean)

  for (const sdkRoot of sdkRoots) {
    const buildToolsDir = path.join(sdkRoot, 'build-tools')
    if (!fs.existsSync(buildToolsDir)) continue
    const versions = fs
      .readdirSync(buildToolsDir, { withFileTypes: true })
      .filter(entry => entry.isDirectory())
      .map(entry => entry.name)
      .sort((left, right) =>
        right.localeCompare(left, undefined, { numeric: true })
      )
    for (const versionName of versions) {
      const candidate = path.join(buildToolsDir, versionName, executable)
      if (fs.existsSync(candidate)) return candidate
    }
  }
  return executable
}

export function dumpApkManifest(apkPath) {
  return execFileSync(
    resolveAapt(),
    ['dump', 'xmltree', apkPath, 'AndroidManifest.xml'],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
  )
}

// Usage: node scripts/verify-apk-manifest.mjs <apk>
if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === path.resolve(process.argv[1])
) {
  const apkPath = process.argv[2]
  if (!apkPath) {
    console.error('Usage: node scripts/verify-apk-manifest.mjs <apk>')
    process.exit(2)
  }
  try {
    verifyNoAutoStartComponents(dumpApkManifest(apkPath))
    console.log(`[android] no auto-start or push components: ${apkPath}`)
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
}
