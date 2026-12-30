// Protocol v2 channel keys: see docs/protocol/v2/channel-keys.md. The desktop
// engine has an identical copy in server/src/core/channelKeysV2.js; shared
// vectors in docs/protocol/vectors/v2/channel.json keep them equal.
import { timingSafeEqual } from 'node:crypto'
import b4a from 'b4a'
import hypercoreCrypto from 'hypercore-crypto'
import { H, KDF, MAC } from '../../server/src/core/protocolV2.js'

export const CHANNEL_KEY_BYTES = 32

// One domain label in ASCII form: 1-63 letters, digits and hyphens, with no
// hyphen at either end and "--" in positions 3-4 only after "xn". Clients
// check the rest of the domain rules (channelName.js).
const HANDLE_REGEX = /^(?!(?!xn)..--)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/
const HEX32_REGEX = /^[0-9a-f]{64}$/

function assertKey(key) {
  if (!key || key.length !== CHANNEL_KEY_BYTES) {
    throw new TypeError('Channel key must be 32 bytes')
  }
  return key
}

export function channelIdFromKey(key) {
  return b4a.toString(H('channel/id', assertKey(key)), 'hex')
}

export function channelTopics(key) {
  assertKey(key)
  return {
    replication: H('topic/channel-replication', key),
    chat: H('topic/channel-chat', key),
  }
}

function toKey32(value) {
  if (typeof value === 'string' && HEX32_REGEX.test(value)) {
    return b4a.from(value, 'hex')
  }
  const bytes = value ? b4a.from(value) : null
  return bytes?.length === 32 ? bytes : null
}

export function createChannelProof({
  key,
  topic,
  challenge,
  proverPublicKey,
  verifierPublicKey,
}) {
  const parts = [topic, challenge, proverPublicKey, verifierPublicKey].map(
    toKey32
  )
  if (parts.some(part => !part)) return null
  const proofKey = KDF(assertKey(key), 'channel/proof-key')
  return MAC(proofKey, 'channel/proof', ...parts)
}

export function verifyChannelProof(input, proof) {
  const expected = createChannelProof(input)
  const actual = toKey32(proof)
  return Boolean(expected && actual && timingSafeEqual(expected, actual))
}

/** ed25519 key pair for this node's writer core in a channel (§6.1). */
export function channelWriterKeyPair(nodeSecret, channelIdHex, generation = 0) {
  if (!nodeSecret || nodeSecret.length !== 32) {
    throw new TypeError('Node secret must be 32 bytes')
  }
  if (!HEX32_REGEX.test(String(channelIdHex || ''))) {
    throw new TypeError('Channel ID must be 64 hex characters')
  }
  if (
    !Number.isInteger(generation) ||
    generation < 0 ||
    generation > 0xffffffff
  ) {
    throw new TypeError('Writer generation must be a uint32')
  }
  const counter = b4a.from([
    (generation >>> 24) & 255,
    (generation >>> 16) & 255,
    (generation >>> 8) & 255,
    generation & 255,
  ])
  const seed = MAC(
    nodeSecret,
    'channel/writer',
    b4a.from(channelIdHex, 'hex'),
    counter
  )
  // hypercore-crypto: the same ed25519 key pairs Hypercore uses; on Bare it
  // runs on sodium, where tweetnacl cannot be bundled.
  return hypercoreCrypto.keyPair(seed)
}

/**
 * Resolves the ID someone joins a channel with (channel-keys.md §3, §4), or
 * null when it breaks the rules. A chosen name and a random ID work the same.
 * `handle` is what the user shares; `channelKey` is the public channel ID.
 */
export function resolveChannelHandle(input) {
  const handle = String(input || '')
    .trim()
    .toLowerCase()
  if (!HANDLE_REGEX.test(handle)) return null
  const key = H('channel/public', handle)
  return { handle, key, channelKey: channelIdFromKey(key) }
}
