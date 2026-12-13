// 商店版收到安装包、脚本等可执行文件时，与微信一致在文件名后加 `.1`：
// 照常传输、CID 校验和做种，只是系统不会把它识别为可直接安装/执行的文件。
// 文件名只用于展示和保存路径，加后缀不影响 CID。
const EXECUTABLE_EXTENSIONS = new Set([
  'aab',
  'apk',
  'apks',
  'app',
  'bat',
  'cmd',
  'com',
  'dex',
  'dmg',
  'exe',
  'ipa',
  'jar',
  'msi',
  'pkg',
  'ps1',
  'sh',
  'so',
  'xapk',
])

export const INERT_FILE_SUFFIX = '.1'

export type Distribution = 'direct' | 'store'

export function resolveDistribution(value: unknown): Distribution {
  // 只有显式标记的直装包才放开；漏设时按商店版处理。
  return String(value || '')
    .trim()
    .toLowerCase() === 'direct'
    ? 'direct'
    : 'store'
}

function readDistributionEnvironment() {
  // Expo inlines EXPO_PUBLIC_* variables at bundle time.
  if (typeof process !== 'undefined') {
    return process.env.EXPO_PUBLIC_MOST_DISTRIBUTION
  }
  return undefined
}

export const DISTRIBUTION = resolveDistribution(readDistributionEnvironment())

export function isExecutableFileName(fileName: string) {
  const name = fileName.trim()
  const dot = name.lastIndexOf('.')
  if (dot <= 0) return false
  return EXECUTABLE_EXTENSIONS.has(name.slice(dot + 1).toLowerCase())
}

export function getReceivedFileName(
  fileName: string,
  distribution: Distribution = DISTRIBUTION
) {
  if (distribution !== 'store' || !isExecutableFileName(fileName)) {
    return fileName
  }
  return `${fileName.trim()}${INERT_FILE_SUFFIX}`
}
