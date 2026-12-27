import {
  completeMentionDraftFromTargets,
  finalizeMentionDraftForSend,
  getMentionTrigger,
  insertMentionIntoDraft,
} from '../../../../server/src/core/chatMentions.js'
import type { ChatMention, ChatMessage } from '../../chat/chatProtocol'
import type { MobileMemberProfile } from '../../mobileCore/types'

/** A node refuses a message with more mentions than this. */
const MAX_MENTIONS = 20
const MAX_SUGGESTIONS = 8

export type MentionTarget = { address: string; label: string; avatar?: string }

/**
 * Members that can be mentioned: everyone with a profile in the channel, plus
 * authors of the loaded messages. Two members with one name get the end of
 * their address in the label, as on the web page.
 */
export function getMentionTargets(
  profiles: MobileMemberProfile[],
  messages: ChatMessage[],
  ownAddress: string,
  blocked: Record<string, string>
): MentionTarget[] {
  const members = new Map<string, { name: string; avatar?: string }>()
  for (const message of messages) {
    if (message.type === 'system') continue
    members.set(message.author.toLowerCase(), {
      name: message.authorName,
      avatar: message.avatar,
    })
  }
  for (const profile of profiles) {
    const address = profile.address.toLowerCase()
    const known = members.get(address)
    members.set(address, {
      name: profile.displayName || known?.name || '',
      avatar: profile.avatar || known?.avatar,
    })
  }
  const targets = [...members]
    .filter(
      ([address]) =>
        /^0x[0-9a-f]{40}$/.test(address) &&
        address !== ownAddress.toLowerCase() &&
        !Object.hasOwn(blocked, address)
    )
    .map(([address, { name, avatar }]) => ({
      address,
      avatar,
      label:
        name.trim().replace(/#[a-f0-9]{4}$/i, '') ||
        `${address.slice(0, 6)}...${address.slice(-4)}`,
    }))
  const counts = new Map<string, number>()
  for (const { label } of targets)
    counts.set(label.toLowerCase(), (counts.get(label.toLowerCase()) || 0) + 1)
  return targets.map(target =>
    counts.get(target.label.toLowerCase())! > 1
      ? {
          ...target,
          label: `${target.label}#${target.address.slice(-4).toUpperCase()}`,
        }
      : target
  )
}

/** Members to offer for the `@` word the caret is in; empty when there is none. */
export function getMentionSuggestions(
  draft: string,
  caret: number,
  targets: MentionTarget[]
) {
  const trigger = getMentionTrigger(draft, caret)
  if (!trigger) return []
  const query = trigger.query.toLowerCase()
  return targets
    .filter(
      target =>
        target.label.toLowerCase().includes(query) ||
        target.address.includes(query)
    )
    .slice(0, MAX_SUGGESTIONS)
}

export function insertMention(
  draft: string,
  caret: number,
  target: MentionTarget
) {
  const trigger = getMentionTrigger(draft, caret)
  if (!trigger) return { content: draft, caret }
  const result = insertMentionIntoDraft(
    { content: draft, mentions: [] },
    target,
    trigger.start,
    trigger.end
  )
  return { content: result.draft.content, caret: result.caret }
}

/** Mentions in the text about to be sent, found by the members' labels. */
export function getDraftMentions(
  draft: string,
  targets: MentionTarget[]
): ChatMention[] {
  const { content } = finalizeMentionDraftForSend({
    content: draft,
    mentions: [],
  })
  return completeMentionDraftFromTargets(
    { content, mentions: [] },
    targets as never[]
  ).mentions.slice(0, MAX_MENTIONS)
}

/** Message text cut into plain and mentioned parts for display. */
export function getMessageParts(
  message: Pick<ChatMessage, 'content' | 'mentions'>
) {
  const { content } = message
  const mentions: ChatMention[] = completeMentionDraftFromTargets({
    content,
    mentions: Array.isArray(message.mentions) ? message.mentions : [],
  }).mentions
  const parts: { text: string; address?: string }[] = []
  let cursor = 0
  for (const { start, end, address } of mentions) {
    if (start > cursor) parts.push({ text: content.slice(cursor, start) })
    parts.push({ text: content.slice(start, end), address })
    cursor = end
  }
  if (cursor < content.length) parts.push({ text: content.slice(cursor) })
  return parts
}
