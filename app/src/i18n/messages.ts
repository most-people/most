import { LOCALES, type Locale } from './locales'
import { appMessages } from './messages/app'
import { coreMessages } from './messages/core'
import { nodeMessages } from './messages/node'
import { chatMessages } from './messages/chat'
import { discoverMessages } from './messages/discover'
import { statusMessages } from './messages/status'
import { quickSendMessages } from './messages/quickSend'
import { filesMessages } from './messages/files'
import { gamesMessages } from './messages/games'
import { reportMessages } from './messages/report'

export const messageDefinitions = {
  ...coreMessages,
  ...appMessages,
  ...nodeMessages,
  ...chatMessages,
  ...discoverMessages,
  ...statusMessages,
  ...quickSendMessages,
  ...filesMessages,
  ...gamesMessages,
  ...reportMessages,
} as const

export type MessageKey = keyof typeof messageDefinitions

function buildLocaleMessages(locale: Locale) {
  const localeMessages = {} as Record<MessageKey, string>
  for (const key of Object.keys(messageDefinitions) as MessageKey[]) {
    localeMessages[key] = messageDefinitions[key][locale]
  }
  return localeMessages
}

export const messages = Object.fromEntries(
  LOCALES.map(locale => [locale, buildLocaleMessages(locale)])
) as Record<Locale, Record<MessageKey, string>>
