/**
 * Pick the interface language from the system's ordered language tags.
 * Accepts BCP 47 tags (zh-Hant-HK) and Java/Apple forms (zh_TW_#Hant).
 * Anything we have no translation for falls back to English.
 *
 * @param {readonly unknown[] | null | undefined} tags
 * @returns {'zh-CN' | 'zh-TW' | 'en'}
 */
export function resolveSystemLocale(tags) {
  for (const tag of tags ?? []) {
    if (typeof tag !== 'string') continue
    const parts = tag
      .toLowerCase()
      .split(/[-_#]+/)
      .filter(Boolean)
    if (parts[0] === 'en') return 'en'
    if (parts[0] !== 'zh') continue
    if (parts.includes('hans')) return 'zh-CN'
    return parts.some(part => ['hant', 'tw', 'hk', 'mo'].includes(part))
      ? 'zh-TW'
      : 'zh-CN'
  }
  return 'en'
}
