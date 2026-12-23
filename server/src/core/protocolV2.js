// Protocol v2 primitives: every hash, MAC and key derivation starts with a
// label. See docs/protocol/v2/envelope.md §3. Shared by the desktop engine
// and the mobile core, so it imports no packages and needs no Buffer global
// (the mobile bundle maps node:crypto to app/backend/node-crypto-shim.mjs).
// Namespace import: the Vite dev server throws on a named import from its
// node:crypto stub as soon as the module loads; the web never calls these.
import * as nodeCrypto from 'node:crypto'

const utf8 = new TextEncoder()

const LABEL_PREFIX = 'most/v2/'
const PURPOSE_REGEX = /^[a-z0-9/-]+$/

export function label(purpose) {
  if (typeof purpose !== 'string' || !PURPOSE_REGEX.test(purpose)) {
    throw new TypeError(`Invalid protocol label purpose: ${purpose}`)
  }
  return utf8.encode(`${LABEL_PREFIX}${purpose}\0`)
}

function toBytes(part) {
  return typeof part === 'string' ? utf8.encode(part) : part
}

/** SHA-256(label(purpose) ‖ parts...). Strings are UTF-8 encoded. */
export function H(purpose, ...parts) {
  const hash = nodeCrypto.createHash('sha256').update(label(purpose))
  for (const part of parts) hash.update(toBytes(part))
  return hash.digest()
}

/** HMAC-SHA256(key, label(purpose) ‖ parts...). */
export function MAC(key, purpose, ...parts) {
  const mac = nodeCrypto.createHmac('sha256', key).update(label(purpose))
  for (const part of parts) mac.update(toBytes(part))
  return mac.digest()
}

/** HMAC-SHA256(key, label(purpose)): a 32-byte subkey. */
export function KDF(key, purpose) {
  return MAC(key, purpose)
}
