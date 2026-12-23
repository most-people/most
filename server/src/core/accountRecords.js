// Account records synced between a user's devices: channel and profile
// records, their timestamps and hashes.
import crypto from 'node:crypto'
import { normalizeChatMemberTagPatch } from '../utils/chatLabels.js'
import { channelHasMember, getChannelMembers } from './channelMembers.js'
import {
  normalizeChannelAvatar,
  normalizeChannelDisplayName,
  uniqueStrings,
} from './channelIdentity.js'
import { normalizeOwnerAddress } from './ownerMetadata.js'
import { getSyncTimestamp } from './syncTimestamp.js'

function hasOwnProperty(value, key) {
  return Object.prototype.hasOwnProperty.call(value || {}, key)
}

export function getOwnerFolded(channel, owner) {
  const value = owner ? channel?.foldedBy?.[owner] : undefined
  return typeof value === 'boolean' ? value : undefined
}

export function hashAccountSyncRecord(record) {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(record))
    .digest('hex')
}

export function stripEmptyChannelSettings(record) {
  const data = { ...record }
  if (!data.remark) delete data.remark
  if (!data.pinned) delete data.pinned
  if (typeof data.folded !== 'boolean') delete data.folded
  return data
}

export function formatAccountChannelForBackup(channel, ownerAddress) {
  const owner = normalizeOwnerAddress(ownerAddress)
  if (!channel || !owner || !channelHasMember(channel, owner)) {
    return null
  }
  const updatedAt = getSyncTimestamp(
    channel.updatedAt ||
      channel.syncUpdatedAt ||
      channel.lastMessageAt ||
      channel.createdAt
  )
  return {
    channelId: channel.channelId,
    channelKey: channel.channelKey,
    type: channel.type,
    createdAt: channel.createdAt,
    lastMessageAt: channel.lastMessageAt || '',
    writerCoreKeys: uniqueStrings(channel.writerCoreKeys),
    member: getChannelMembers(channel).find(member => member.address === owner),
    remark: channel.remarks?.[owner] || '',
    pinned: Boolean(channel.pinnedBy?.[owner]),
    folded: getOwnerFolded(channel, owner),
    updatedAt,
  }
}

export function normalizeAccountProfileRecord(
  ownerAddress,
  record,
  timestamp = Date.now()
) {
  const owner = normalizeOwnerAddress(ownerAddress)
  if (!owner || !record || typeof record !== 'object') return null
  const hasTag = hasOwnProperty(record, 'tag')
  const tagPatch = normalizeChatMemberTagPatch(record.tag, hasTag)
  if (tagPatch.action === 'invalid') return null
  const updatedAt = getSyncTimestamp(
    record.updatedAt || record.syncUpdatedAt,
    timestamp
  )
  const profile = {
    displayName: normalizeChannelDisplayName(record.displayName, owner),
    avatar: normalizeChannelAvatar(record.avatar),
    updatedAt,
  }
  if (tagPatch.action === 'set') profile.tag = tagPatch.tag
  if (tagPatch.action === 'clear') profile.tag = null
  return profile
}

export function getRecordUpdatedAt(record) {
  return getSyncTimestamp(
    record?.updatedAt ||
      record?.syncUpdatedAt ||
      record?.deletedAt ||
      record?.publishedAt,
    0
  )
}
