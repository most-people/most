// Unsent chat text, kept per account and chat on this device.
const CHAT_DRAFT_STORAGE_PREFIX = 'mostbox.chat.drafts'

export function getChatDraftStorageKey(address) {
  const normalizedAddress = String(address || '')
    .trim()
    .toLowerCase()
  return normalizedAddress
    ? `${CHAT_DRAFT_STORAGE_PREFIX}:${normalizedAddress}`
    : ''
}

/** @returns {Record<string, string>} */
export function readStoredChatDrafts(storageKey, storage = getStorage()) {
  if (!storageKey || !storage) return {}
  try {
    const parsed = JSON.parse(storage.getItem(storageKey) || '{}')
    if (!parsed || typeof parsed !== 'object') return {}
    return Object.fromEntries(
      Object.entries(parsed).filter(
        ([channelKey, draft]) =>
          channelKey && typeof draft === 'string' && draft
      )
    )
  } catch {
    return {}
  }
}

/** @returns {Record<string, string>} */
export function setChatDraft(drafts, channelKey, draft) {
  if (!channelKey || (drafts[channelKey] || '') === draft) return drafts
  const next = { ...drafts, [channelKey]: draft }
  if (!draft) delete next[channelKey]
  return next
}

/** What is left of a draft once `sent` went out: text typed meanwhile stays. */
export function getDraftAfterSend(draft, sent) {
  const text = String(draft || '').trimStart()
  return text.startsWith(sent) ? text.slice(sent.length).trimStart() : draft
}

/**
 * Stores one chat's draft. Reads what is stored first, so another tab's
 * drafts for other chats are kept.
 */
export function storeChatDraft(
  storageKey,
  channelKey,
  draft,
  storage = getStorage()
) {
  if (!storageKey || !channelKey || !storage) return
  try {
    const stored = readStoredChatDrafts(storageKey, storage)
    const next = setChatDraft(stored, channelKey, draft)
    if (next === stored) return
    if (Object.keys(next).length === 0) storage.removeItem(storageKey)
    else storage.setItem(storageKey, JSON.stringify(next))
  } catch {}
}

export function clearStoredChatDrafts(address, storage = getStorage()) {
  const storageKey = getChatDraftStorageKey(address)
  if (!storageKey || !storage) return
  try {
    storage.removeItem(storageKey)
  } catch {}
}

function getStorage() {
  if (typeof window === 'undefined') return undefined
  return window.localStorage
}
