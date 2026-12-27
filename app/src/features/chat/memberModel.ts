import type { ChatMessage } from '../../chat/chatProtocol'
import type {
  MobileChannelPresence,
  MobileMemberProfile,
} from '../../mobileCore/types'

export type ChannelMember = {
  address: string
  label: string
  avatar?: string
  online: boolean
}

/**
 * Everyone known in the channel: authors of the loaded messages, members with
 * a profile, and members present now. There is no member registry, so someone
 * who joined without any of these is not known.
 */
export function getChannelMembers(
  profiles: MobileMemberProfile[],
  messages: ChatMessage[],
  presence: MobileChannelPresence[] = []
): ChannelMember[] {
  const members = new Map<string, Omit<ChannelMember, 'address'>>()
  const add = (
    author: string,
    name?: string,
    avatar?: string,
    online = false
  ) => {
    const address = author.toLowerCase()
    if (!/^0x[0-9a-f]{40}$/.test(address)) return
    const known = members.get(address)
    members.set(address, {
      label: name?.trim().replace(/#[a-f0-9]{4}$/i, '') || known?.label || '',
      avatar: avatar || known?.avatar,
      online: online || known?.online || false,
    })
  }
  for (const message of messages) {
    if (message.type !== 'system')
      add(message.author, message.authorName, message.avatar)
  }
  for (const item of presence)
    if (item.online) add(item.address, item.displayName, item.avatar, true)
  // Profiles last: the name and avatar a member chose for this channel.
  for (const item of profiles) add(item.address, item.displayName, item.avatar)
  return [...members]
    .map(([address, member]) => ({
      address,
      ...member,
      label: member.label || `${address.slice(0, 6)}...${address.slice(-4)}`,
    }))
    .sort((left, right) => Number(right.online) - Number(left.online))
}

/** Members sharing a name get the end of their address, as on the web page. */
export function withDistinctLabels<
  T extends { address: string; label: string },
>(members: T[]): T[] {
  const counts = new Map<string, number>()
  for (const { label } of members)
    counts.set(label.toLowerCase(), (counts.get(label.toLowerCase()) || 0) + 1)
  return members.map(member =>
    counts.get(member.label.toLowerCase())! > 1
      ? {
          ...member,
          label: `${member.label}#${member.address.slice(-4).toUpperCase()}`,
        }
      : member
  )
}
