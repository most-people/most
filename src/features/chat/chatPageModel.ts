import type { Channel, ChannelMention, ChannelMessage } from '~/lib/channelApi'
import { getFileSubtype, type FileSubtype } from '~/lib/filePreview'
import { shortAddress } from '~/lib/format'
import { messageMentionsAddress } from '~server/src/core/chatMentions.js'
import type { MemberTag } from '~/lib/localizedTag'
import { parseChannelHash, toChannelName } from '~/lib/channelName'
import { isChannelCredential } from '~server/src/core/chatRoom.js'

export const CHAT_FILE_ROOT = 'chat-file'

export type ChannelMentionUnreadPreview = {
  authorName: string
  content: string
  timestamp: number
}

export type ChannelMentionUnreadPreviewMap = Record<
  string,
  ChannelMentionUnreadPreview
>

export type AttachmentDownloadState = {
  status: 'checking' | 'ready' | 'downloading' | 'available' | 'error'
  message?: string
}

export type ChannelLastReadMap = Record<string, number>
export type ChannelMentionUnreadMap = Record<string, boolean>
export type ComposerSelection = { start: number; end: number }
export type MentionDraft = { content: string; mentions: ChannelMention[] }
export type MentionTarget = { address: string; label: string }
export type DisplayedChannelMemberProfile = {
  address: string
  displayName: string
  avatar?: string
  tag?: MemberTag
  hasPersistedProfile?: boolean
  profileUpdatedAt?: number
  firstSeenAt: number
  lastSeenAt: number
  index: number
}
export type MentionCandidate = {
  address: string
  label: string
  tag?: string
  avatarSrc: string
  online: boolean
}

type BrowserAudioContextConstructor = typeof AudioContext

export function getChannelKey(
  channel?: Pick<Channel, 'channelKey' | 'name'> | null
) {
  return channel?.channelKey || channel?.name || ''
}

// 列表以 channelKey 作为 React key；重复项会让列表渲染出多余或残留的行。
export function dedupeChannels(channels: Channel[]) {
  const byKey = new Map<string, Channel>()
  for (const channel of channels) {
    const key = getChannelKey(channel)
    const existing = byKey.get(key)
    if (!existing) {
      byKey.set(key, channel)
    } else if (!existing.remark && channel.remark) {
      byKey.set(key, { ...existing, remark: channel.remark })
    }
  }
  return [...byKey.values()]
}

export function getChannelId(
  channel?: Pick<Channel, 'channelId' | 'name'> | null
) {
  return channel?.channelId || channel?.name || ''
}

function getObjectRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : {}
}

export function getSocketEventChannelKeys(data: unknown) {
  const record = getObjectRecord(data)
  const keys = new Set<string>()
  const addKey = (value: unknown) => {
    const key = String(value || '').trim()
    if (key) keys.add(key)
  }

  addKey(record.channelKey)
  addKey(record.channel)
  if (Array.isArray(record.channels)) {
    record.channels.forEach(channel => {
      const channelRecord = getObjectRecord(channel)
      addKey(channelRecord.channelKey)
      addKey(channelRecord.channel)
      addKey(channelRecord.name)
    })
  }

  return [...keys]
}

export function getChannelTitle(
  channel?: Pick<Channel, 'remark' | 'channelId' | 'name'> | null
) {
  const id = getChannelId(channel)
  // A 52-character private credential is too long to read as a title.
  const title = isChannelCredential(id)
    ? `${id.slice(0, 8)}…`
    : toChannelName(id)
  return channel?.remark || title
}

export function getRequestedChannelNameFromLocation() {
  if (typeof window === 'undefined') return ''
  return parseChannelHash(window.location.hash)
}

export function getAttachmentKind(file: File, fileName: string): FileSubtype {
  if (file.type.startsWith('image/')) return 'image'
  if (file.type.startsWith('video/')) return 'video'
  if (file.type.startsWith('audio/')) return 'audio'
  if (file.type.startsWith('text/')) return 'text'
  return getFileSubtype(fileName)
}

export function hasAddressSuffix(name?: string) {
  return /#[a-fA-F0-9]{4}$/.test(String(name || '').trim())
}

export function normalizeMemberAddress(address?: string) {
  return String(address || '')
    .trim()
    .toLowerCase()
}

export function getMentionCandidateBaseName(name?: string, address?: string) {
  const displayName = String(name || '')
    .trim()
    .replace(/#[a-fA-F0-9]{4}$/, '')
  return displayName || shortAddress(address) || 'Unknown'
}

export function formatMentionCandidateLabel({
  name,
  address,
  duplicateName = false,
}: {
  name?: string
  address?: string
  duplicateName?: boolean
}) {
  const baseName = getMentionCandidateBaseName(name, address)
  if (!duplicateName || !address || hasAddressSuffix(baseName)) {
    return baseName
  }
  return `${baseName}#${address.slice(-4).toUpperCase()}`
}

export function formatChannelMentionUnreadPreview(
  message?: ChannelMessage | null
) {
  if (!message) return null
  const content = String(message.content || '').trim()
  if (!content) return null
  const authorName = String(message.authorName || '').trim()
  return {
    authorName: authorName || shortAddress(message.author) || 'Unknown',
    content,
    timestamp: Number(message.timestamp) || Date.now(),
  }
}

export function shouldShowChannelMentionUnread(
  channelKey: string,
  message: ChannelMessage | undefined,
  userAddress?: string
) {
  if (!channelKey || !message) return false
  const isSelfMessage =
    normalizeMemberAddress(message.author) ===
    normalizeMemberAddress(userAddress)
  return !isSelfMessage && messageMentionsAddress(message, userAddress)
}

export function getLatestUnreadMentionMessage(
  messages: ChannelMessage[],
  readAt: number,
  userAddress?: string
) {
  return messages.reduce<ChannelMessage | null>((latest, message) => {
    const timestamp = Number(message?.timestamp)
    if (!Number.isFinite(timestamp) || timestamp <= readAt) return latest
    const isSelfMessage =
      normalizeMemberAddress(message.author) ===
      normalizeMemberAddress(userAddress)
    if (isSelfMessage || !messageMentionsAddress(message, userAddress)) {
      return latest
    }
    if (!latest || timestamp > (Number(latest.timestamp) || 0)) return message
    return latest
  }, null)
}

export function formatChannelMentionPreviewText(
  preview?: ChannelMentionUnreadPreview
) {
  if (!preview) return ''
  return `${preview.authorName}: ${preview.content}`
}

export function stringifyMemberTag(tag: MemberTag | undefined) {
  if (tag === null) return 'null'
  if (!tag) return 'undefined'
  return JSON.stringify(
    Object.keys(tag)
      .sort((a, b) => a.localeCompare(b))
      .map(key => [key, tag[key]])
  )
}

export function getBrowserAudioContextConstructor():
  BrowserAudioContextConstructor | undefined {
  if (typeof window === 'undefined') return undefined
  const audioWindow = window as Window &
    typeof globalThis & {
      webkitAudioContext?: BrowserAudioContextConstructor
    }
  return audioWindow.AudioContext || audioWindow.webkitAudioContext
}

// Messages from the same sender within this window, on the same day, are
// drawn as one group: avatar and name once, time once at the end.
export const MESSAGE_GROUP_WINDOW_MS = 5 * 60 * 1000

export function isMessageGroupContinuation(
  previous: { author?: string; timestamp?: number | string } | undefined,
  message: { author?: string; timestamp?: number | string }
) {
  if (!previous?.author || !message.author) return false
  if (previous.author.toLowerCase() !== message.author.toLowerCase()) {
    return false
  }
  const previousTime = new Date(previous.timestamp ?? NaN)
  const messageTime = new Date(message.timestamp ?? NaN)
  const gap = messageTime.getTime() - previousTime.getTime()
  if (!(gap >= 0 && gap <= MESSAGE_GROUP_WINDOW_MS)) return false
  return previousTime.toDateString() === messageTime.toDateString()
}
