import { I18nManager, Platform, Settings } from 'react-native'

import { resolveSystemLocale } from '../../../server/src/core/systemLocale.js'
import type { Locale } from './locales'

/** The interface language for someone who has not chosen one yet. */
export function getSystemLocale(): Locale {
  if (Platform.OS === 'web') {
    return resolveSystemLocale(
      typeof navigator === 'undefined' ? [] : navigator.languages
    )
  }
  if (Platform.OS === 'ios') {
    const languages: unknown = Settings.get('AppleLanguages')
    return resolveSystemLocale(Array.isArray(languages) ? languages : [])
  }
  return resolveSystemLocale([I18nManager.getConstants().localeIdentifier])
}
