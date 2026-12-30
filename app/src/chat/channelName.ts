import tr46 from 'tr46'
import { createChannelNames } from '../../../server/src/core/channelName.js'
import { parseChatChannelInput } from '../../../server/src/core/chatRoom.js'

export const { toChannelId, isJoinableId, toChannelName } =
  createChannelNames(tr46)

/** The channel ID in a typed name, ID or share link; '' for another link. */
export function parseChannelInput(value: string) {
  return parseChatChannelInput(value, undefined, toChannelId)
}
