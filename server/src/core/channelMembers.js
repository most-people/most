// Channel member list: normalize, read and update the members recorded on a
// channel, and validate member profile events.
import { ValidationError } from '../utils/errors.js'
import {
  normalizeChatMemberTagPatch,
  normalizeLocalizedChatTag,
} from '../utils/chatLabels.js'
import {
  CHANNEL_MEMBER_PROFILE_TIME_FUTURE_TOLERANCE_MS,
  isChannelMemberProfileEventEntry,
} from './channelMessage.js'
import {
  normalizeChannelAvatar,
  normalizeChannelDisplayName,
  uniqueStrings,
} from './channelIdentity.js'
import { normalizeOwnerAddress } from './ownerMetadata.js'

function hasOwnProperty(value, key) {
  return Object.prototype.hasOwnProperty.call(value || {}, key)
}

export function normalizeMemberProfileUpdatedAt(
  input,
  { strict = false } = {}
) {
  if (input === undefined || input === null || input === '') return 0
  const value = Number(input)
  if (!Number.isFinite(value) || value <= 0) {
    if (strict) throw new ValidationError('Invalid profileUpdatedAt')
    return 0
  }
  return Math.floor(value)
}

export function channelHasMember(channel, ownerAddress) {
  const normalizedOwner = normalizeOwnerAddress(ownerAddress)
  if (!normalizedOwner || !Array.isArray(channel?.members)) return false
  return channel.members.some(
    member => normalizeOwnerAddress(member?.address) === normalizedOwner
  )
}

export function upsertChannelMember(channel, options = {}) {
  const address = normalizeOwnerAddress(options.ownerAddress)
  if (!address) return false

  if (!Array.isArray(channel.members)) {
    channel.members = []
  }

  const hasDisplayName = hasOwnProperty(options, 'displayName')
  const displayName = normalizeChannelDisplayName(options.displayName, address)
  const hasTag = hasOwnProperty(options, 'tag')
  const tagPatch = normalizeChatMemberTagPatch(options.tag, hasTag)
  if (tagPatch.action === 'invalid') {
    throw new ValidationError('Invalid member tag')
  }
  const avatar = normalizeChannelAvatar(options.avatar)
  const profileUpdatedAt = normalizeMemberProfileUpdatedAt(
    options.profileUpdatedAt,
    { strict: false }
  )
  const existing = channel.members.find(
    member => normalizeOwnerAddress(member?.address) === address
  )

  if (existing) {
    let changed = false
    if (existing.address !== address) {
      existing.address = address
      changed = true
    }
    if (hasDisplayName && displayName && existing.displayName !== displayName) {
      existing.displayName = displayName
      changed = true
    }
    if (Object.prototype.hasOwnProperty.call(options, 'avatar')) {
      const currentAvatar = normalizeChannelAvatar(existing.avatar)
      if (currentAvatar !== avatar) {
        if (avatar) {
          existing.avatar = avatar
        } else {
          delete existing.avatar
        }
        changed = true
      }
    }
    if (tagPatch.action === 'set') {
      if (
        JSON.stringify(normalizeLocalizedChatTag(existing.tag) || {}) !==
        JSON.stringify(tagPatch.tag)
      ) {
        existing.tag = tagPatch.tag
        changed = true
      }
    } else if (tagPatch.action === 'clear') {
      if (existing.tag !== null) {
        existing.tag = null
        changed = true
      }
    }
    if (
      profileUpdatedAt > 0 &&
      normalizeMemberProfileUpdatedAt(existing.profileUpdatedAt) !==
        profileUpdatedAt
    ) {
      existing.profileUpdatedAt = profileUpdatedAt
      changed = true
    }
    if (!existing.joinedAt) {
      existing.joinedAt = new Date().toISOString()
      changed = true
    }
    return changed
  }

  const member = {
    address,
    displayName,
    joinedAt: new Date().toISOString(),
  }
  if (avatar) {
    member.avatar = avatar
  }
  if (tagPatch.action === 'set') {
    member.tag = tagPatch.tag
  } else if (tagPatch.action === 'clear') {
    member.tag = null
  }
  if (profileUpdatedAt > 0) {
    member.profileUpdatedAt = profileUpdatedAt
  }
  channel.members.push(member)
  return true
}

export function normalizeChannelMemberProfileEvent(
  message,
  { strict = false } = {}
) {
  if (!isChannelMemberProfileEventEntry(message)) {
    if (strict) throw new ValidationError('Invalid member profile event')
    return null
  }

  const member = message?.member
  if (!member || typeof member !== 'object' || Array.isArray(member)) {
    if (strict) throw new ValidationError('Invalid member profile payload')
    return null
  }

  const author = normalizeOwnerAddress(message.author)
  const address = normalizeOwnerAddress(member.address)
  if (!author || !address || author !== address) {
    if (strict) {
      throw new ValidationError('member profile author mismatch')
    }
    return null
  }

  const profileUpdatedAt = normalizeMemberProfileUpdatedAt(
    member.profileUpdatedAt,
    { strict }
  )
  if (!profileUpdatedAt) {
    return null
  }
  if (
    profileUpdatedAt >
    Date.now() + CHANNEL_MEMBER_PROFILE_TIME_FUTURE_TOLERANCE_MS
  ) {
    if (strict) throw new ValidationError('profileUpdatedAt is too far ahead')
    return null
  }

  const hasDisplayName = hasOwnProperty(member, 'displayName')
  const hasAvatar = hasOwnProperty(member, 'avatar')
  const hasTag = hasOwnProperty(member, 'tag')
  const tagPatch = normalizeChatMemberTagPatch(member.tag, hasTag)
  if (tagPatch.action === 'invalid') {
    if (strict) throw new ValidationError('Invalid member tag')
    return null
  }

  const profile = {
    address,
    ownerAddress: address,
    profileUpdatedAt,
  }
  if (hasDisplayName) {
    profile.displayName = normalizeChannelDisplayName(
      member.displayName,
      address
    )
  }
  if (hasAvatar) {
    profile.avatar = normalizeChannelAvatar(member.avatar)
  }
  if (tagPatch.action === 'set') {
    profile.tag = tagPatch.tag
  } else if (tagPatch.action === 'clear') {
    profile.tag = null
  }

  return {
    profile,
    hasDisplayName,
    hasAvatar,
    hasTag,
  }
}

export function getChannelMembers(channel) {
  const members = Array.isArray(channel?.members) ? channel.members : []
  return members
    .map((member, index) => ({
      address: normalizeOwnerAddress(member?.address),
      displayName: normalizeChannelDisplayName(
        member?.displayName,
        normalizeOwnerAddress(member?.address)
      ),
      avatar: normalizeChannelAvatar(member?.avatar),
      tag: member?.tag === null ? null : normalizeLocalizedChatTag(member?.tag),
      profileUpdatedAt: normalizeMemberProfileUpdatedAt(
        member?.profileUpdatedAt
      ),
      joinedAt: String(member?.joinedAt || ''),
      _index: index,
    }))
    .filter(member => member.address && member.joinedAt)
    .sort((a, b) => {
      const timeDiff =
        new Date(a.joinedAt).getTime() - new Date(b.joinedAt).getTime()
      return timeDiff || a._index - b._index
    })
    .map(({ _index, ...member }) => {
      const next = member.avatar ? member : { ...member, avatar: undefined }
      if (next.tag === undefined) delete next.tag
      if (!next.profileUpdatedAt) delete next.profileUpdatedAt
      return next
    })
}

export function getChannelMemberAddresses(channel) {
  const members = Array.isArray(channel?.members) ? channel.members : []
  return uniqueStrings(
    members.map(member => normalizeOwnerAddress(member?.address))
  )
}
