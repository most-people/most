// 桌面引擎与移动核心共用：文件库里的文件名可以带文件夹路径。
const DANGEROUS_PREFIXES = /^[\s.]+|[\s.]+$/
const RESERVED_NAMES = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i

/**
 * 清理文件名以防止安全问题
 * @param {string} filename - 原始文件名
 * @returns {string} - 清理后的文件名
 */
export function sanitizeFilename(filename) {
  if (typeof filename !== 'string') {
    throw new Error('Filename must be a string')
  }

  let sanitized = filename

  // 将反斜杠规范化为正斜杠（S3 风格路径）
  sanitized = sanitized.replace(/\\/g, '/')

  // 移除危险字符但保留 / 以支持文件夹路径
  sanitized = sanitized.replace(/[<>:"|?*\x00-\x1f]/g, '_')

  // 移除危险前缀/后缀
  sanitized = sanitized.replace(DANGEROUS_PREFIXES, '')

  // 防止路径遍历
  while (sanitized.includes('..')) {
    sanitized = sanitized.replace(/\.\./g, '_')
  }

  // 规范多个连续斜杠
  sanitized = sanitized.replace(/\/{2,}/g, '/')

  // 移除首尾斜杠
  sanitized = sanitized.replace(/^\/+|\/+$/g, '')

  // 单独清理每个路径段
  const segments = sanitized.split('/')
  const safeSegments = segments.map(seg => {
    let safe = seg.replace(/[<>:"|?*]/g, '_')
    const baseName = safe.replace(/\.[^.]+$/, '')
    if (RESERVED_NAMES.test(baseName)) {
      safe = '_' + safe
    }
    return safe.substring(0, 255) || 'unnamed'
  })

  sanitized = safeSegments.join('/')

  return sanitized || 'unnamed_file'
}
