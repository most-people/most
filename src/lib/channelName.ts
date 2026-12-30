import tr46 from 'tr46'
import { createChannelNames } from '~server/src/core/channelName.js'
import {
  getChannelIdFromHash,
  parseChatChannelInput,
} from '~server/src/core/chatRoom.js'

export const { toChannelId, isJoinableId, toChannelName } =
  createChannelNames(tr46)

/** The channel ID in a typed name, ID or share link; '' for another link. */
export function parseChannelInput(value: string, baseUrl?: string) {
  return parseChatChannelInput(value, baseUrl, toChannelId)
}

export function parseChannelHash(hash: string) {
  return getChannelIdFromHash(hash, toChannelId)
}
