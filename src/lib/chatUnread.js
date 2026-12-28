import { isBlockedAuthor } from '../../server/src/core/chatBlocks.js'
import { messageMentionsAddress } from '../../server/src/core/chatMentions.js'

const CHAT_READ_STORAGE_PREFIX = 'mostbox.chat.lastReadAt'

export function getChannelActivityTime(channel) {
  return (
    Date.parse(channel?.lastMessageAt || '') ||
    Date.parse(channel?.createdAt || '') ||
    0
  )
}

export function getChatReadStorageKey(address) {
  const normalizedAddress = String(address || '')
    .trim()
    .toLowerCase()
  return normalizedAddress
    ? `${CHAT_READ_STORAGE_PREFIX}:${normalizedAddress}`
    : ''
}

function getChannelReadTimestamp(timestamp, now = Date.now()) {
  const value = Number(timestamp)
  const nextValue = Number.isFinite(value) && value > 0 ? value : now
  return Math.max(0, Math.floor(nextValue))
}

export function readStoredChannelLastReadAt(
  storageKey,
  storage = getStorage()
) {
  if (!storageKey || !storage) return {}
  try {
    const value = storage.getItem(storageKey)
    if (!value) return {}
    const parsed = JSON.parse(value)
    if (!parsed || typeof parsed !== 'object') return {}

    return Object.entries(parsed).reduce((result, [name, timestamp]) => {
      const value = Number(timestamp)
      if (name && Number.isFinite(value) && value >= 0) {
        result[name] = value
      }
      return result
    }, {})
  } catch {
    return {}
  }
}

export function writeStoredChannelLastReadAt(
  storageKey,
  value,
  storage = getStorage()
) {
  if (!storageKey || !storage) return
  try {
    storage.setItem(storageKey, JSON.stringify(value))
  } catch {}
}

export function markChannelReadInMap(
  previous,
  channelName,
  timestamp = Date.now(),
  now = Date.now()
) {
  if (!channelName) return { changed: false, value: previous }
  const nextTimestamp = getChannelReadTimestamp(timestamp, now)
  if ((previous[channelName] || 0) >= nextTimestamp) {
    return { changed: false, value: previous }
  }
  return {
    changed: true,
    value: { ...previous, [channelName]: nextTimestamp },
  }
}

export function initializeChannelLastReadAt(
  previous,
  channels,
  now = Date.now()
) {
  let changed = false
  const next = { ...previous }
  for (const channel of channels) {
    const channelKey = channel?.channelKey || channel?.name
    if (!channelKey || next[channelKey] !== undefined) continue
    next[channelKey] = getChannelReadTimestamp(
      getChannelActivityTime(channel),
      now
    )
    changed = true
  }
  return { changed, value: changed ? next : previous }
}

export function applyIncomingChannelMessageReadState(
  previous,
  {
    channelName,
    messageTime,
    messageAuthor = '',
    userAddress = '',
    now = Date.now(),
  }
) {
  if (!channelName) {
    return { changed: false, notify: false, value: previous }
  }

  const timestamp = getChannelReadTimestamp(messageTime, now)
  const isSelfMessage =
    String(messageAuthor || '').toLowerCase() ===
    String(userAddress || '').toLowerCase()

  if (isSelfMessage) {
    return {
      ...markChannelReadInMap(previous, channelName, timestamp, now),
      notify: false,
    }
  }

  const readAt = previous[channelName] || 0
  if (readAt < timestamp) {
    return { changed: false, notify: true, value: previous }
  }

  const nextTimestamp = Math.max(0, timestamp - 1)
  if (readAt === nextTimestamp) {
    return { changed: false, notify: true, value: previous }
  }

  return {
    changed: true,
    notify: true,
    value: { ...previous, [channelName]: nextTimestamp },
  }
}

/**
 * A blocked person's message must not make a chat unread: a chat that was read
 * up to now stays read. One with other unread messages is left alone.
 */
export function applyBlockedChannelMessageReadState(
  previous,
  { channelName, activityTime, messageTime }
) {
  if (!channelName || activityTime > (previous[channelName] || 0)) {
    return { changed: false, value: previous }
  }
  return markChannelReadInMap(previous, channelName, messageTime)
}

/**
 * Which kinds of unread messages a page of history holds: ones the user sees,
 * and ones hidden because their author is blocked.
 *
 * @param {Array<{ author?: string, timestamp?: number }>} messages
 * @param {{ lastReadAt?: number, userAddress?: string, blocked: Record<string, string> }} options
 */
export function getUnreadVisibility(
  messages,
  { lastReadAt = 0, userAddress = '', blocked }
) {
  const own = String(userAddress || '').toLowerCase()
  const unread = messages.filter(
    message =>
      Number(message?.timestamp) > lastReadAt &&
      String(message?.author || '').toLowerCase() !== own
  )
  return {
    visible: unread.some(message => !isBlockedAuthor(blocked, message.author)),
    hidden: unread.some(message => isBlockedAuthor(blocked, message.author)),
  }
}

export function hasUnreadChannelMessage(channel, channelLastReadAt) {
  const channelKey = channel?.channelKey || channel?.name
  const activityTime = getChannelActivityTime(channel)
  return activityTime > (channelLastReadAt[channelKey] || 0)
}

export function applyIncomingChannelMentionUnreadState(
  previous,
  { channelName, message, userAddress = '' }
) {
  if (!channelName) return { changed: false, value: previous }

  const isSelfMessage =
    String(message?.author || '').toLowerCase() ===
    String(userAddress || '').toLowerCase()
  if (isSelfMessage || !messageMentionsAddress(message, userAddress)) {
    return { changed: false, value: previous }
  }

  if (previous[channelName]) return { changed: false, value: previous }
  return {
    changed: true,
    value: { ...previous, [channelName]: true },
  }
}

/**
 * @param {Record<string, boolean>} previous
 * @param {{ channelName: string, messages?: Array<{ author?: string, timestamp?: number, mentions?: Array<{ address?: string }> }>, userAddress?: string, lastReadAt?: number }} options
 */
export function applyHistoricalChannelMentionUnreadState(
  previous,
  { channelName, messages = [], userAddress = '', lastReadAt = 0 }
) {
  if (!channelName) return { changed: false, value: previous }
  if (previous[channelName]) return { changed: false, value: previous }

  const readAt = Number(lastReadAt)
  const normalizedReadAt =
    Number.isFinite(readAt) && readAt > 0 ? Math.floor(readAt) : 0
  const normalizedUserAddress = String(userAddress || '').toLowerCase()
  const hasUnreadMention = (Array.isArray(messages) ? messages : []).some(
    message => {
      const timestamp = Number(message?.timestamp)
      if (!Number.isFinite(timestamp) || timestamp <= normalizedReadAt) {
        return false
      }
      const isSelfMessage =
        String(message?.author || '').toLowerCase() === normalizedUserAddress
      return !isSelfMessage && messageMentionsAddress(message, userAddress)
    }
  )

  if (!hasUnreadMention) return { changed: false, value: previous }
  return {
    changed: true,
    value: { ...previous, [channelName]: true },
  }
}

export function clearChannelMentionUnreadInMap(previous, channelName) {
  if (!channelName || !previous[channelName]) {
    return { changed: false, value: previous }
  }

  const next = { ...previous }
  delete next[channelName]
  return { changed: true, value: next }
}

export function hasUnreadChannelMention(channel, channelMentionUnread) {
  const channelKey = channel?.channelKey || channel?.name
  return Boolean(channelMentionUnread[channelKey])
}

function getStorage() {
  if (typeof window === 'undefined') return undefined
  return window.localStorage
}
