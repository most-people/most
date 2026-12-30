import {
  addBlockedAuthor,
  normalizeBlockedAuthors,
  removeBlockedAuthor,
  withoutBlockedMessages,
} from '../../../../server/src/core/chatBlocks.js'
import { messageMentionsAddress } from '../../../../server/src/core/chatMentions.js'
import { isChannelCredential } from '../../../../server/src/core/chatRoom.js'
import { toChannelName } from '../../chat/channelName'
import {
  getChatMessageTimestamp,
  isOwnChatMessage,
  mergeChatMessages,
  normalizeChatChannel,
  type ChatMessage,
} from '../../chat/chatProtocol'

// Messages are rendered newest first; the separator belongs above the newer message.
export function shouldShowMessageTime(
  message: ChatMessage,
  older?: ChatMessage
) {
  const timestamp = getChatMessageTimestamp(message)
  if (!timestamp) return false
  const previous = older ? getChatMessageTimestamp(older) : 0
  return (
    !previous ||
    timestamp - previous >= 5 * 60 * 1000 ||
    new Date(timestamp).toDateString() !== new Date(previous).toDateString()
  )
}

export type JoinedChannel = {
  /** Public channel ID (64 hex); the key the app uses for a conversation. */
  name: string
  /**
   * What people type to join: a public name or a private credential.
   * Empty when unknown.
   */
  handle: string
  remark: string
  pinned: boolean
  /** Public channel (channel-keys §4): anyone who knows the name can read. */
  public: boolean
}

/**
 * Channel name to show: the name people know, else the public ID. A private
 * credential is a secret and is never used as a label.
 */
export function channelLabel(channel: Pick<JoinedChannel, 'name' | 'handle'>) {
  return channel.handle && !isChannelCredential(channel.handle)
    ? toChannelName(channel.handle)
    : channel.name
}

/** Remark if set, else `#label`. */
export function channelDisplayName(
  channel: Pick<JoinedChannel, 'name' | 'handle' | 'remark'>
) {
  return channel.remark || `#${channelLabel(channel)}`
}

/** What to copy or share so a friend can join: the handle, never the ID. */
export function channelShareText(
  channel: Pick<JoinedChannel, 'name' | 'handle'>
) {
  return `#${channel.handle || channel.name}`
}

export function getJoinedChannels(
  channels: Array<{
    channelKey?: unknown
    channelId?: unknown
    handle?: unknown
    name?: unknown
    remark?: unknown
    pinned?: unknown
    public?: unknown
  }>
): JoinedChannel[] {
  const result = new Map<string, JoinedChannel>()
  for (const channel of channels) {
    const key = channel.channelKey || channel.channelId || channel.name
    const name = typeof key === 'string' ? normalizeChatChannel(key) : ''
    if (!name || result.has(name)) continue
    // JoinedChannel entries already carry `handle`; keep them idempotent so
    // re-normalizing them in another screen never falls back to the channel key.
    const handle =
      typeof channel.channelId === 'string' && channel.channelId
        ? channel.channelId
        : typeof channel.handle === 'string'
          ? channel.handle
          : ''
    result.set(name, {
      name,
      handle,
      remark: typeof channel.remark === 'string' ? channel.remark : '',
      pinned: channel.pinned === true,
      public: channel.public === true,
    })
  }
  return [...result.values()].sort(
    (left, right) => Number(right.pinned) - Number(left.pinned)
  )
}

/**
 * Adds the channel a join returned, so its handle shows at once: through a
 * remote node the list is not sent again after a join.
 */
export function addJoinedChannel(
  channels: JoinedChannel[],
  joined: Parameters<typeof getJoinedChannels>[0][number]
): JoinedChannel[] {
  return getJoinedChannels([joined, ...channels])
}

export function normalizeHiddenConversations(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return [
    ...new Set(
      value
        .filter((item): item is string => typeof item === 'string')
        .map(normalizeChatChannel)
        .filter(Boolean)
    ),
  ]
}

/**
 * What this device saved about conversations (drafts, read marks, blocked
 * people, hidden groups), keyed by node and address, with the entries of
 * `guest` also given to `account`. What the account has already stays.
 */
export function copyConversations(
  records: Record<string, unknown>,
  guest: string,
  account: string
) {
  const next = { ...records }
  for (const [key, value] of Object.entries(records)) {
    if (!key.endsWith(`:${guest}`)) continue
    const target = key.slice(0, -guest.length) + account
    if (key.startsWith('state:')) {
      const from = normalizeConversationState(value)
      const to = normalizeConversationState(records[target])
      next[target] = {
        drafts: { ...from.drafts, ...to.drafts },
        readAt: { ...from.readAt, ...to.readAt },
        blocked: { ...from.blocked, ...to.blocked },
      }
    } else {
      next[target] ??= normalizeHiddenConversations(value)
    }
  }
  return next
}

/** The same records without those of `address`. */
export function dropConversations(
  records: Record<string, unknown>,
  address: string
) {
  return Object.fromEntries(
    Object.entries(records).filter(([key]) => !key.endsWith(`:${address}`))
  )
}

export function getRemainingHiddenConversations(
  hidden: string[],
  messages: Record<string, ChatMessage[]>,
  state: ConversationState,
  ownAddress: string
) {
  return hidden.filter(name => {
    if (!Object.hasOwn(state.readAt, name) || !Object.hasOwn(messages, name))
      return true
    return !messages[name].some(
      message =>
        message.type !== 'system' &&
        !isOwnChatMessage(message, ownAddress) &&
        getChatMessageTimestamp(message) > state.readAt[name]
    )
  })
}

export type ConversationState = {
  drafts: Record<string, string>
  readAt: Record<string, number>
  // author key -> display name captured when the user was blocked
  blocked: Record<string, string>
}

export function normalizeConversationState(value: unknown): ConversationState {
  const state =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {}
  const entries = (value: unknown) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.entries(value)
      : []
  return {
    drafts: Object.fromEntries(
      entries(state.drafts)
        .filter(([name, draft]) => name && typeof draft === 'string' && draft)
        .map(([name, draft]) => [normalizeChatChannel(name), draft])
        .filter(([name]) => name)
    ),
    readAt: Object.fromEntries(
      entries(state.readAt)
        .filter(
          ([name, timestamp]) =>
            name &&
            typeof timestamp === 'number' &&
            Number.isFinite(timestamp) &&
            timestamp >= 0
        )
        .map(([name, timestamp]) => [normalizeChatChannel(name), timestamp])
        .filter(([name]) => name)
    ),
    blocked: normalizeBlockedAuthors(state.blocked),
  }
}

export function blockAuthor(
  state: ConversationState,
  author: string,
  name: string
): ConversationState {
  const blocked = addBlockedAuthor(state.blocked, author, name)
  return blocked === state.blocked ? state : { ...state, blocked }
}

export function unblockAuthor(
  state: ConversationState,
  author: string
): ConversationState {
  const blocked = removeBlockedAuthor(state.blocked, author)
  return blocked === state.blocked ? state : { ...state, blocked }
}

export { withoutBlockedMessages }

export function withoutBlockedChannelMessages(
  messages: Record<string, ChatMessage[]>,
  blocked: Record<string, string>
) {
  if (!Object.keys(blocked).length) return messages
  return Object.fromEntries(
    Object.entries(messages).map(([name, items]) => [
      name,
      withoutBlockedMessages(items, blocked),
    ])
  )
}

export function getConversationDraft(
  state: ConversationState,
  channel: string
) {
  return Object.hasOwn(state.drafts, channel) ? state.drafts[channel] : ''
}

export function setConversationDraft(
  state: ConversationState,
  channel: string,
  draft: string
): ConversationState {
  const name = normalizeChatChannel(channel)
  if (!name || getConversationDraft(state, name) === draft) return state
  const drafts = { ...state.drafts, [name]: draft }
  if (!draft) delete drafts[name]
  return { ...state, drafts }
}

/**
 * The draft once `sent` went out: what was typed while it was being sent
 * stays, the sent text does not, so it is not sent again.
 */
export function clearSentDraft(
  state: ConversationState,
  channel: string,
  sent: string
): ConversationState {
  const draft = getConversationDraft(state, channel).trimStart()
  if (!draft.startsWith(sent)) return state
  return setConversationDraft(
    state,
    channel,
    draft.slice(sent.length).trimStart()
  )
}

export function markConversationRead(
  state: ConversationState,
  channel: string,
  messages: ChatMessage[]
): ConversationState {
  const latest = messages.reduce(
    (timestamp, message) =>
      message.type === 'system'
        ? timestamp
        : Math.max(timestamp, getChatMessageTimestamp(message)),
    0
  )
  const previous = Object.hasOwn(state.readAt, channel)
    ? state.readAt[channel]
    : -1
  if (previous >= latest) return state
  return { ...state, readAt: { ...state.readAt, [channel]: latest } }
}

export type ConversationSummary = JoinedChannel & {
  draft: string
  lastMessage?: ChatMessage
  lastMessageAt: number
  unread: number
  /** An unread message mentions the user. */
  mentioned: boolean
}

export function getConversationSummaries(
  channels: JoinedChannel[],
  messages: Record<string, ChatMessage[]>,
  state: ConversationState,
  ownAddress: string,
  hidden: string[] = [],
  query = ''
): ConversationSummary[] {
  const search = normalizeChatChannel(query)
  return channels
    .filter(channel => !hidden.includes(channel.name))
    .map(channel => {
      const history = Object.hasOwn(messages, channel.name)
        ? mergeChatMessages(messages[channel.name]).filter(
            message => message.type !== 'system'
          )
        : []
      const lastMessage = history.at(-1)
      const lastRead = Object.hasOwn(state.readAt, channel.name)
        ? state.readAt[channel.name]
        : null
      const unread =
        lastRead === null
          ? []
          : history.filter(
              message =>
                !isOwnChatMessage(message, ownAddress) &&
                getChatMessageTimestamp(message) > lastRead
            )
      return {
        ...channel,
        draft: getConversationDraft(state, channel.name),
        lastMessage,
        lastMessageAt: lastMessage ? getChatMessageTimestamp(lastMessage) : 0,
        unread: unread.length,
        mentioned: unread.some(message =>
          messageMentionsAddress(message, ownAddress)
        ),
      }
    })
    .filter(
      channel =>
        !search ||
        `${channel.name} ${channelLabel(channel)} ${channel.remark} ${channel.lastMessage?.content || ''} ${channel.lastMessage?.attachment?.fileName || ''}`
          .toLocaleLowerCase()
          .includes(search)
    )
    .sort(
      (left, right) =>
        Number(right.pinned) - Number(left.pinned) ||
        right.lastMessageAt - left.lastMessageAt
    )
}
