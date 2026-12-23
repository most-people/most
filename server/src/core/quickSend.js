// Quick send (docs/protocol/v2/chat.md §8.4): text and files sent between the
// devices signed in to one account, as `send` entries in the account sync
// log. Shared by the desktop engine and the mobile core, so this file imports
// only node: builtins and relative paths.

export const QUICK_SEND_KIND = 'send'
export const QUICK_SEND_TEXT_MAX = 4000
export const QUICK_SEND_FILE_NAME_MAX = 255
/** Files up to this size are fetched by the other online devices at once. */
export const QUICK_SEND_AUTO_RECEIVE_BYTES = 50 * 1024 * 1024
/** Older items are not fetched by themselves (a newly signed-in device). */
export const QUICK_SEND_AUTO_RECEIVE_WINDOW_MS = 24 * 60 * 60 * 1000
export const QUICK_SEND_PAGE_SIZE = 100
export const QUICK_SEND_PLATFORMS = Object.freeze([
  'android',
  'ios',
  'windows',
  'macos',
  'linux',
  'web',
])

const ID_REGEX = /^[0-9a-f]{32}$/
// CIDv1, base32 multibase. The download recomputes the CID, so this only
// keeps obviously broken values out of the list.
const CID_REGEX = /^b[a-z2-7]{20,120}$/
const PLATFORMS = new Set(QUICK_SEND_PLATFORMS)

export class QuickSendError extends Error {
  constructor(message, code = 'VALIDATION_ERROR') {
    super(message)
    this.name = 'ValidationError'
    this.code = code
  }
}

function toHex(bytes) {
  let hex = ''
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0')
  return hex
}

export function newQuickSendId(randomBytes) {
  return toHex(randomBytes(16))
}

export function isQuickSendId(id) {
  return typeof id === 'string' && ID_REGEX.test(id)
}

/** Maps Node's process.platform to a quick send platform. */
export function platformFromNode(platform) {
  if (platform === 'win32') return 'windows'
  if (platform === 'darwin') return 'macos'
  if (platform === 'android' || platform === 'ios') return platform
  return 'linux'
}

function normalizePlatform(value) {
  return PLATFORMS.has(value) ? value : null
}

/** Builds the `data` of a new `send` entry; throws QuickSendError. */
export function buildQuickSendData(input = {}) {
  const platform = normalizePlatform(input.platform)
  if (!platform) throw new QuickSendError('Unknown sending platform')
  const from = { platform }
  if (input.type === 'text') {
    const text = typeof input.text === 'string' ? input.text : ''
    if (!text.trim()) throw new QuickSendError('Text is required')
    if (text.length > QUICK_SEND_TEXT_MAX) {
      throw new QuickSendError(
        `Text must be at most ${QUICK_SEND_TEXT_MAX} characters`
      )
    }
    return { type: 'text', text, from }
  }
  if (input.type === 'file') {
    const cid = String(input.cid || '')
    if (!CID_REGEX.test(cid)) throw new QuickSendError('Invalid CID')
    const fileName = String(input.fileName || '').trim()
    if (!fileName || fileName.length > QUICK_SEND_FILE_NAME_MAX) {
      throw new QuickSendError('Invalid file name')
    }
    const size = Number(input.size)
    if (!Number.isSafeInteger(size) || size < 0) {
      throw new QuickSendError('File size must be a non-negative integer')
    }
    return { type: 'file', cid, fileName, size, from }
  }
  throw new QuickSendError('Quick send type must be text or file')
}

/**
 * Turns an account sync entry into a list item, or null when it is not a
 * valid `send` entry (entries from other implementations are not trusted).
 */
export function toQuickSendItem(entry, localDeviceId = null) {
  if (!entry || entry.kind !== QUICK_SEND_KIND || entry.deleted) return null
  if (!isQuickSendId(entry.id)) return null
  let data
  try {
    data = buildQuickSendData({
      ...entry.data,
      platform: entry.data?.from?.platform,
    })
  } catch {
    return null
  }
  return {
    id: entry.id,
    ...data,
    sentAt: entry.updatedAt,
    deviceId: entry.deviceId,
    mine: Boolean(localDeviceId) && entry.deviceId === localDeviceId,
  }
}

function compareItems(left, right) {
  if (left.sentAt !== right.sentAt) return left.sentAt - right.sentAt
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0
}

function cursorOf(item) {
  return `${item.sentAt}.${item.id}`
}

function parseCursor(value) {
  const match = /^(\d+)\.([0-9a-f]{32})$/.exec(String(value || ''))
  return match ? { sentAt: Number(match[1]), id: match[2] } : null
}

/**
 * One page of items, oldest first: the newest `limit` items before the
 * `before` cursor. `nextBefore` reads the page before this one; null when
 * there is none. Nothing is dropped: every item is reachable page by page.
 */
export function pageQuickSendItems(entries, options = {}) {
  const limit = Math.min(
    QUICK_SEND_PAGE_SIZE,
    Math.max(1, Number(options.limit) || QUICK_SEND_PAGE_SIZE)
  )
  const before = parseCursor(options.before)
  const items = []
  for (const entry of entries) {
    const item = toQuickSendItem(entry, options.localDeviceId)
    if (!item) continue
    if (before && compareItems(item, before) >= 0) continue
    items.push(item)
  }
  items.sort(compareItems)
  const page = items.slice(Math.max(0, items.length - limit))
  return {
    items: page,
    nextBefore: items.length > page.length ? cursorOf(page[0]) : null,
  }
}

/**
 * Whether this device fetches a received file without being asked: a file
 * from another device, at most QUICK_SEND_AUTO_RECEIVE_BYTES, sent in the
 * last QUICK_SEND_AUTO_RECEIVE_WINDOW_MS, not held here already, and not
 * auto-received here before (`received`, see parseAutoReceived): a file the
 * user deleted after it arrived is not fetched again.
 */
export function shouldAutoReceive(
  item,
  { held = false, received = null, now = Date.now() } = {}
) {
  return (
    Boolean(item) &&
    item.type === 'file' &&
    !item.mine &&
    !held &&
    !received?.has(item.id) &&
    item.size <= QUICK_SEND_AUTO_RECEIVE_BYTES &&
    now - item.sentAt <= QUICK_SEND_AUTO_RECEIVE_WINDOW_MS
  )
}

/**
 * The items this device has auto-received, kept in its own data folder as
 * `{ "<id>": <sentAt> }` so that a restart (which reports every entry
 * again) does not fetch a file the user has since deleted. Only items still
 * inside the auto-receive window are kept: older ones are never fetched
 * anyway. Unreadable content counts as empty.
 */
export const QUICK_SEND_RECEIVED_FILE = 'quick-send-received.json'

export function parseAutoReceived(text, now = Date.now()) {
  const received = new Map()
  let data
  try {
    data = JSON.parse(String(text || ''))
  } catch {
    return received
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return received
  for (const [id, sentAt] of Object.entries(data)) {
    if (
      isQuickSendId(id) &&
      Number.isFinite(sentAt) &&
      now - sentAt <= QUICK_SEND_AUTO_RECEIVE_WINDOW_MS
    ) {
      received.set(id, sentAt)
    }
  }
  return received
}

export function serializeAutoReceived(received, now = Date.now()) {
  const kept = {}
  for (const [id, sentAt] of received) {
    if (now - sentAt <= QUICK_SEND_AUTO_RECEIVE_WINDOW_MS) kept[id] = sentAt
  }
  return JSON.stringify(kept)
}
