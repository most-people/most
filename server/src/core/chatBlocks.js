// Who the user hides on this device, shared by the web page and the mobile app:
// a map of author key -> name shown when the user was blocked. Blocking never
// touches the node: the messages are still received, stored and replicated.

/** @returns {string} */
export function getBlockedAuthorKey(author) {
  const value = typeof author === 'string' ? author.trim() : ''
  return /^0x[0-9a-f]{40}$/i.test(value) ? value.toLowerCase() : value
}

/** @returns {Record<string, string>} */
export function normalizeBlockedAuthors(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  return Object.fromEntries(
    Object.entries(value)
      .map(([author, name]) => [
        getBlockedAuthorKey(author),
        typeof name === 'string' ? name : '',
      ])
      .filter(([author]) => author)
  )
}

/** @returns {boolean} */
export function isBlockedAuthor(blocked, author) {
  return Object.hasOwn(blocked, getBlockedAuthorKey(author))
}

/** @returns {Record<string, string>} */
export function addBlockedAuthor(blocked, author, name) {
  const key = getBlockedAuthorKey(author)
  if (!key || Object.hasOwn(blocked, key)) return blocked
  return { ...blocked, [key]: name }
}

/** @returns {Record<string, string>} */
export function removeBlockedAuthor(blocked, author) {
  const key = getBlockedAuthorKey(author)
  if (!Object.hasOwn(blocked, key)) return blocked
  const next = { ...blocked }
  delete next[key]
  return next
}

/**
 * @template {{ type?: string, author?: string }} T
 * @param {T[]} messages
 * @param {Record<string, string>} blocked
 * @returns {T[]}
 */
export function withoutBlockedMessages(messages, blocked) {
  if (!Object.keys(blocked).length) return messages
  return messages.filter(
    message =>
      message.type === 'system' || !isBlockedAuthor(blocked, message.author)
  )
}
