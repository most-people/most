import {
  enAboutMessages,
  zhCNAboutMessages,
  zhTWAboutMessages,
} from './messages/about'
import {
  enCoreMessages,
  zhCNCoreMessages,
  zhTWCoreMessages,
} from './messages/core'
import {
  enDownloadMessages,
  zhCNDownloadMessages,
  zhTWDownloadMessages,
} from './messages/download'
import {
  enDocsMessages,
  zhCNDocsMessages,
  zhTWDocsMessages,
} from './messages/docs'
import { enCidMessages, zhCNCidMessages, zhTWCidMessages } from './messages/cid'
import {
  enPingMessages,
  zhCNPingMessages,
  zhTWPingMessages,
} from './messages/ping'
import {
  enSendMessages,
  zhCNSendMessages,
  zhTWSendMessages,
} from './messages/send'
import {
  enReportMessages,
  zhCNReportMessages,
  zhTWReportMessages,
} from './messages/report'
import {
  enFeedbackMessages,
  zhCNFeedbackMessages,
  zhTWFeedbackMessages,
} from './messages/feedback'
import {
  enGamesMessages,
  zhCNGamesMessages,
  zhTWGamesMessages,
} from './messages/games'
import {
  enPortalMessages,
  zhCNPortalMessages,
  zhTWPortalMessages,
} from './messages/portal'
import {
  enConnectionMessages,
  zhCNConnectionMessages,
  zhTWConnectionMessages,
} from './messages/connection'
import {
  enChatMessages,
  zhCNChatMessages,
  zhTWChatMessages,
} from './messages/chat'
import {
  enChatJoinMessages,
  zhCNChatJoinMessages,
  zhTWChatJoinMessages,
} from './messages/chatJoin'
import {
  enFilesMessages,
  zhCNFilesMessages,
  zhTWFilesMessages,
} from './messages/files'
import {
  enIdentityMessages,
  zhCNIdentityMessages,
  zhTWIdentityMessages,
} from './messages/identity'
import {
  enWeb3Messages,
  zhCNWeb3Messages,
  zhTWWeb3Messages,
} from './messages/web3'
import {
  enAdminMessages,
  zhCNAdminMessages,
  zhTWAdminMessages,
} from './messages/admin'
import {
  enProfileMessages,
  zhCNProfileMessages,
  zhTWProfileMessages,
} from './messages/profile'

export const DEFAULT_LOCALE = 'zh-CN'
export const LOCALE_STORAGE_KEY = 'mostbox.locale'

export const LOCALES = ['zh-CN', 'zh-TW', 'en'] as const

export type Locale = (typeof LOCALES)[number]

export const localeNames: Record<Locale, string> = {
  'zh-CN': '简体中文',
  'zh-TW': '繁體中文',
  en: 'English',
}

export const zhCNMessages = {
  ...zhCNCoreMessages,
  ...zhCNAboutMessages,
  ...zhCNDownloadMessages,
  ...zhCNDocsMessages,
  ...zhCNCidMessages,
  ...zhCNPingMessages,
  ...zhCNSendMessages,
  ...zhCNFeedbackMessages,
  ...zhCNReportMessages,
  ...zhCNGamesMessages,
  ...zhCNPortalMessages,
  ...zhCNConnectionMessages,
  ...zhCNChatMessages,
  ...zhCNChatJoinMessages,
  ...zhCNFilesMessages,
  ...zhCNIdentityMessages,
  ...zhCNWeb3Messages,
  ...zhCNAdminMessages,
  ...zhCNProfileMessages,
} as const

export type MessageKey = keyof typeof zhCNMessages

const enMessages = {
  ...enCoreMessages,
  ...enAboutMessages,
  ...enDownloadMessages,
  ...enDocsMessages,
  ...enCidMessages,
  ...enPingMessages,
  ...enSendMessages,
  ...enFeedbackMessages,
  ...enReportMessages,
  ...enGamesMessages,
  ...enPortalMessages,
  ...enConnectionMessages,
  ...enChatMessages,
  ...enChatJoinMessages,
  ...enFilesMessages,
  ...enIdentityMessages,
  ...enWeb3Messages,
  ...enAdminMessages,
  ...enProfileMessages,
} satisfies Record<MessageKey, string>

const zhTWMessages = {
  ...zhTWCoreMessages,
  ...zhTWAboutMessages,
  ...zhTWDownloadMessages,
  ...zhTWDocsMessages,
  ...zhTWCidMessages,
  ...zhTWPingMessages,
  ...zhTWSendMessages,
  ...zhTWFeedbackMessages,
  ...zhTWReportMessages,
  ...zhTWGamesMessages,
  ...zhTWPortalMessages,
  ...zhTWConnectionMessages,
  ...zhTWChatMessages,
  ...zhTWChatJoinMessages,
  ...zhTWFilesMessages,
  ...zhTWIdentityMessages,
  ...zhTWWeb3Messages,
  ...zhTWAdminMessages,
  ...zhTWProfileMessages,
} satisfies Record<MessageKey, string>

export const messages = {
  'zh-CN': zhCNMessages,
  'zh-TW': zhTWMessages,
  en: enMessages,
} satisfies Record<Locale, Record<MessageKey, string>>
