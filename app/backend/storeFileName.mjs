// 商店版收到安装包、脚本等可执行文件时，与微信一致在文件名后加 `.1`：
// 照常传输、CID 校验和做种，只是系统不会把它识别为可直接安装/执行的文件。
// 文件名只用于展示和保存路径，加后缀不影响 CID。界面（收文件确认）和
// 移动核心（所有下载路径，含快传自动接收与保存全部文件）共用这一规则。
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

/** @returns {'direct' | 'store'} */
export function resolveDistribution(value) {
  // 只有显式标记的直装包才放开；漏设时按商店版处理。
  return String(value || '')
    .trim()
    .toLowerCase() === 'direct'
    ? 'direct'
    : 'store'
}

export function isExecutableFileName(fileName) {
  const name = String(fileName || '').trim()
  const dot = name.lastIndexOf('.')
  if (dot <= 0) return false
  return EXECUTABLE_EXTENSIONS.has(name.slice(dot + 1).toLowerCase())
}

/** 商店版给可执行文件加 `.1`；已加过的不会再加（`.1` 不是可执行扩展名）。 */
export function storeReceivedFileName(fileName, distribution) {
  if (distribution !== 'store' || !isExecutableFileName(fileName)) {
    return fileName
  }
  return `${String(fileName).trim()}${INERT_FILE_SUFFIX}`
}
