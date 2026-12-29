import path from 'node:path'

import b4a from 'b4a'
import { uniqueStrings } from '../core/channelIdentity.js'
import { channelIdFromKey } from '../core/channelKeysV2.js'
import { keepUnrecognizedRecords } from '../core/keepUnrecognized.js'
import { readMetadataFile } from './metadataFile.js'

export function getChannelsMetadataPath(dataPath) {
  return path.join(dataPath, 'channels.json')
}

export function getChannelConfigPath(dataPath) {
  return path.join(dataPath, 'channel-config.json')
}

export function loadChannelConfig(dataPath) {
  return readMetadataFile(getChannelConfigPath(dataPath), {
    label: 'channel config',
    fallback: () => ({}),
    parse: data => {
      const parsed = JSON.parse(data)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new TypeError('channel config metadata must be an object')
      }
      return parsed
    },
  })
}

export function loadChannelsMetadata(dataPath) {
  return readMetadataFile(getChannelsMetadataPath(dataPath), {
    label: 'channels',
    fallback: () => [],
    parse: data => {
      const channels = JSON.parse(data)
      if (!Array.isArray(channels)) {
        throw new TypeError('channels metadata must be an array')
      }
      const loaded = []
      const unrecognized = []
      for (const channel of channels) {
        const record =
          channel && typeof channel === 'object'
            ? normalizeChannelRecord(channel)
            : null
        if (record) loaded.push(record)
        else unrecognized.push(channel)
      }
      keepUnrecognizedRecords(getChannelsMetadataPath(dataPath), unrecognized)
      return loaded
    },
  })
}

const HEX_64_REGEX = /^[0-9a-f]{64}$/

// Records carry the channel secret key and derive the public channel key
// from it; a record whose key does not match is not loaded and is kept
// in channels-unrecognized.json.
function normalizeChannelRecord(channel) {
  if (
    typeof channel.secretKey !== 'string' ||
    !HEX_64_REGEX.test(channel.secretKey)
  )
    return null
  const channelKey = channelIdFromKey(b4a.from(channel.secretKey, 'hex'))
  if (channel.channelKey !== channelKey || !channel.channelId) return null
  return {
    ...channel,
    name: channel.channelId,
    writerGeneration: Number.isInteger(channel.writerGeneration)
      ? channel.writerGeneration
      : 0,
    writerCoreKeys: uniqueStrings(channel.writerCoreKeys),
  }
}

export function serializeChannelsMetadata(channels) {
  return JSON.stringify(
    channels.map(channel => ({
      channelId: channel.channelId,
      channelKey: channel.channelKey,
      name: channel.channelId,
      secretKey: channel.secretKey,
      kind: channel.kind,
      type: channel.type,
      createdAt: channel.createdAt,
      lastMessageAt: channel.lastMessageAt || '',
      writerGeneration: channel.writerGeneration || 0,
      localWriterCoreKey: channel.localWriterCoreKey,
      writerCoreKeys: uniqueStrings(channel.writerCoreKeys),
      members: Array.isArray(channel.members) ? channel.members : [],
      remarks: channel.remarks,
      pinnedBy: channel.pinnedBy,
      foldedBy: channel.foldedBy,
      mergedAt: channel.mergedAt,
    })),
    null,
    2
  )
}
