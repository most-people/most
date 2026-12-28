import {
  addBlockedAuthor,
  normalizeBlockedAuthors,
  removeBlockedAuthor,
} from '../../server/src/core/chatBlocks.js'

// People hidden on this device, kept per account.
const CHAT_BLOCKED_STORAGE_PREFIX = 'mostbox.chat.blocked'

export function getChatBlockedStorageKey(address) {
  const normalizedAddress = String(address || '')
    .trim()
    .toLowerCase()
  return normalizedAddress
    ? `${CHAT_BLOCKED_STORAGE_PREFIX}:${normalizedAddress}`
    : ''
}

/** @returns {Record<string, string>} */
export function readStoredBlockedAuthors(storageKey, storage = getStorage()) {
  if (!storageKey || !storage) return {}
  try {
    return normalizeBlockedAuthors(
      JSON.parse(storage.getItem(storageKey) || '{}')
    )
  } catch {
    return {}
  }
}

/**
 * Blocks or unblocks one person. Reads what is stored first, so another tab's
 * changes are kept. Throws when the list cannot be saved.
 *
 * @returns {Record<string, string>}
 */
export function storeBlockedAuthor(
  storageKey,
  author,
  name,
  blocked,
  storage = getStorage()
) {
  const stored = readStoredBlockedAuthors(storageKey, storage)
  const next = blocked
    ? addBlockedAuthor(stored, author, name)
    : removeBlockedAuthor(stored, author)
  if (next !== stored) storage.setItem(storageKey, JSON.stringify(next))
  return next
}

function getStorage() {
  if (typeof window === 'undefined') return undefined
  return window.localStorage
}
