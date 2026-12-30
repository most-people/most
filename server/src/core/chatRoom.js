const MAX_SHOWN_LENGTH = 20

/**
 * A channel ID or name as shown on screen. Whoever has the whole ID can join,
 * so a long one, such as a random ID, is cut; copying gives all of it.
 *
 * @param {string} name
 * @returns {string}
 */
export function shortenChannelName(name) {
  const chars = Array.from(name)
  return chars.length > MAX_SHOWN_LENGTH
    ? `${chars.slice(0, MAX_SHOWN_LENGTH).join('')}…`
    : name
}

const BASE32_ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567'

function encodeBase32(bytes) {
  let result = ''
  const bitLength = bytes.length * 8

  for (let bitOffset = 0; bitOffset < bitLength; bitOffset += 5) {
    let value = 0
    for (let bit = 0; bit < 5; bit += 1) {
      const sourceBit = bitOffset + bit
      value <<= 1
      if (sourceBit < bitLength) {
        value |= (bytes[Math.floor(sourceBit / 8)] >> (7 - (sourceBit % 8))) & 1
      }
    }
    result += BASE32_ALPHABET[value]
  }

  return result
}

export function normalizeChatChannelId(input) {
  return String(input || '')
    .trim()
    .toLowerCase()
}

export function createRandomChannelId(getRandomValues) {
  const fillRandomValues =
    getRandomValues ||
    globalThis.crypto?.getRandomValues?.bind(globalThis.crypto)
  if (!fillRandomValues) {
    throw new Error('Secure random number generation is unavailable')
  }

  const bytes = new Uint8Array(32)
  fillRandomValues(bytes)
  return encodeBase32(bytes)
}

// `toChannelId` turns a name into the ID to join with (channelName.js).
export function getChannelIdFromHash(
  hash,
  toChannelId = normalizeChatChannelId
) {
  const encodedId = String(hash || '').replace(/^#/, '')
  if (!encodedId) return ''

  try {
    return toChannelId(decodeURIComponent(encodedId))
  } catch {
    return ''
  }
}

export function parseChatChannelInput(
  value,
  baseUrl = 'http://localhost',
  toChannelId = normalizeChatChannelId
) {
  const input = String(value || '').trim()
  if (!input) return ''
  if (input.startsWith('#')) return getChannelIdFromHash(input, toChannelId)

  if (input.includes('://') || input.startsWith('/')) {
    try {
      const url = new URL(input, baseUrl)
      const pathname = url.pathname.replace(/\/+$/, '')
      // A node invite link that opens a chat (nodeInviteLink.ts). Only the chat
      // is taken; this does not switch nodes.
      if (pathname === '/connect') {
        const target = new URLSearchParams(url.hash.slice(1)).get('to') || ''
        return target.startsWith('/chat/#')
          ? getChannelIdFromHash(target.slice('/chat/'.length), toChannelId)
          : ''
      }
      if (pathname !== '/chat') return ''
      return getChannelIdFromHash(url.hash, toChannelId)
    } catch {
      return ''
    }
  }

  return toChannelId(input)
}

export function buildChatSharePath(channelId) {
  return `/chat/#${encodeURIComponent(normalizeChatChannelId(channelId))}`
}

export function buildChatShareUrl(channelId, origin) {
  return `${String(origin || '').replace(/\/$/, '')}${buildChatSharePath(channelId)}`
}
