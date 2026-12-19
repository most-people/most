import { normalizeAvatar, normalizeDisplayName } from './shared.js'

export function normalizeChannelDisplayName(input, fallbackAddress = '') {
  return normalizeDisplayName(
    input,
    fallbackAddress ? fallbackAddress.slice(0, 10) : ''
  )
}

export function normalizeChannelAvatar(input) {
  return normalizeAvatar(input)
}

export function normalizeChannelId(input) {
  return String(input || '')
    .trim()
    .toLowerCase()
}

export function normalizeChannelKey(input) {
  return normalizeChannelId(input)
}

export function isSpecialChannel(channel = {}) {
  return [channel.name, channel.channelId, channel.channelKey].some(value =>
    String(value || '').includes('.')
  )
}

export function uniqueStrings(values = []) {
  return [
    ...new Set(values.map(value => String(value || '').trim()).filter(Boolean)),
  ]
}
