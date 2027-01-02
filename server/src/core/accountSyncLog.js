// Account sync (docs/protocol/v2/chat.md §8, signatures.md §7.4): every device
// signed in to an account appends to its own single-writer log core; entries
// are sealed with the account's sync key and merged last-writer-wins per
// kind:id. Shared by the desktop engine and the mobile core, so this file
// imports only node: builtins and relative paths. The caller passes the
// packages: `b4a`, tweetnacl's `secretbox`, and how to load and save state.
// Namespace import for the Vite dev server; see protocolV2.js.
import * as nodeCrypto from 'node:crypto'
import { H } from './protocolV2.js'
import { freshLookup } from './topicRefresh.js'

export const ACCOUNT_HELLO_TYPE = 'account-hello'
export const ACCOUNT_SYNC_ENVELOPE_PREFIX = 'ma://1'
const ENTRY_VERSION = 1
const ADDRESS_REGEX = /^0x[0-9a-f]{40}$/
const SYNC_KEY_REGEX = /^0x[0-9a-f]{64}$/
const CORE_KEY_REGEX = /^[0-9a-f]{64}$/
const NONCE_REGEX = /^[0-9a-f]{32}$/
const MAX_WRITER_CORES = 64
const SCAN_BATCH_DELAY_MS = 250
const DEFAULT_REFRESH_DELAYS = [5000, 15000, 30000, 60000]
// A device counts toward "devices" while its hello was heard this recently;
// a lost device drops out, so the single-device warning can come back.
export const DEVICE_ACTIVE_MS = 30 * 24 * 60 * 60 * 1000

const utf8Encoder = new TextEncoder()
const utf8Decoder = new TextDecoder()
const BASE64 =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

export class AccountSyncError extends Error {
  constructor(message) {
    super(message)
    this.name = 'ValidationError'
    this.code = 'VALIDATION_ERROR'
  }
}

export function hexToBytes(hex) {
  const clean = String(hex).replace(/^0x/, '')
  const bytes = new Uint8Array(clean.length / 2)
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16)
  }
  return bytes
}

export function bytesToHex(bytes) {
  let hex = ''
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0')
  return hex
}

function encodeBase64(bytes) {
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0
    const n = (a << 16) | (b << 8) | c
    out += BASE64[(n >> 18) & 63] + BASE64[(n >> 12) & 63]
    out += i + 1 < bytes.length ? BASE64[(n >> 6) & 63] : '='
    out += i + 2 < bytes.length ? BASE64[n & 63] : '='
  }
  return out
}

function decodeBase64(text) {
  const clean = String(text)
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean) || clean.length % 4 !== 0) {
    throw new TypeError('Invalid base64')
  }
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0
  const bytes = new Uint8Array((clean.length / 4) * 3 - padding)
  let j = 0
  for (let i = 0; i < clean.length; i += 4) {
    const n =
      (BASE64.indexOf(clean[i]) << 18) |
      (BASE64.indexOf(clean[i + 1]) << 12) |
      ((clean[i + 2] === '=' ? 0 : BASE64.indexOf(clean[i + 2])) << 6) |
      (clean[i + 3] === '=' ? 0 : BASE64.indexOf(clean[i + 3]))
    if (j < bytes.length) bytes[j++] = (n >> 16) & 255
    if (j < bytes.length) bytes[j++] = (n >> 8) & 255
    if (j < bytes.length) bytes[j++] = n & 255
  }
  return bytes
}

export function normalizeAccountAddress(input) {
  const address = String(input || '')
    .trim()
    .toLowerCase()
  if (!ADDRESS_REGEX.test(address)) {
    throw new AccountSyncError('valid account address is required')
  }
  return address
}

export function normalizeSyncKey(input) {
  const syncKey = String(input || '')
    .trim()
    .toLowerCase()
  const prefixed = syncKey.startsWith('0x') ? syncKey : `0x${syncKey}`
  if (!SYNC_KEY_REGEX.test(prefixed)) {
    throw new AccountSyncError('valid sync key is required')
  }
  return prefixed
}

/** signatures.md §7.4: both topics from the raw 32-byte sync key. */
export function accountSyncTopics(syncKey) {
  const key = hexToBytes(normalizeSyncKey(syncKey))
  return {
    topic: H('topic/account-sync', key),
    helloTopic: H('topic/account-sync-chat', key),
  }
}

/** `updatedAt` of an entry that any other entry for the record replaces. */
const YIELDING_UPDATED_AT = 1

function normalizeEntry(input) {
  const kind = String(input?.kind || '').trim()
  const id = String(input?.id || '').trim()
  const deviceId = String(input?.deviceId || '').trim()
  const updatedAt = Number(input?.updatedAt)
  if (!kind || !id || !deviceId || !Number.isFinite(updatedAt)) {
    throw new TypeError('Invalid account sync entry')
  }
  return {
    v: ENTRY_VERSION,
    kind,
    id,
    deviceId,
    updatedAt,
    deleted: input.deleted === true,
    data: input.deleted === true ? null : (input.data ?? null),
  }
}

/** chat.md §8.1 envelope; `secretbox` is tweetnacl's (XSalsa20-Poly1305). */
export function sealAccountEntry(entry, syncKey, secretbox) {
  const normalized = normalizeEntry(entry)
  const nonce = new Uint8Array(nodeCrypto.randomBytes(secretbox.nonceLength))
  const sealed = secretbox(
    utf8Encoder.encode(JSON.stringify(normalized)),
    nonce,
    hexToBytes(normalizeSyncKey(syncKey))
  )
  return [
    ACCOUNT_SYNC_ENVELOPE_PREFIX,
    encodeBase64(nonce),
    encodeBase64(sealed),
  ].join('.')
}

/** Returns null when the envelope cannot be opened or is malformed. */
export function openAccountEntry(envelope, syncKey, secretbox) {
  try {
    const [prefix, nonce64, sealed64] = String(envelope || '').split('.')
    if (prefix !== ACCOUNT_SYNC_ENVELOPE_PREFIX || !nonce64 || !sealed64) {
      return null
    }
    const opened = secretbox.open(
      decodeBase64(sealed64),
      decodeBase64(nonce64),
      hexToBytes(normalizeSyncKey(syncKey))
    )
    if (!opened) return null
    const parsed = JSON.parse(utf8Decoder.decode(opened))
    if (parsed?.v !== ENTRY_VERSION) return null
    return normalizeEntry(parsed)
  } catch {
    return null
  }
}

function compareText(left, right) {
  return left < right ? -1 : left > right ? 1 : 0
}

/** chat.md §8.2: (updatedAt, deviceId, JSON(data)); the larger one wins. */
export function compareAccountEntries(left, right) {
  return (
    left.updatedAt - right.updatedAt ||
    compareText(left.deviceId, right.deviceId) ||
    compareText(JSON.stringify(left.data), JSON.stringify(right.data))
  )
}

/**
 * One account log per signed-in account. Devices find each other through an
 * account-hello on the chat swarm (hello topic) and replicate the log cores
 * over the file swarm (sync topic). The node keeps only the sync key, never
 * the account seed.
 *
 * Options:
 * - store, swarm, chatSwarm: Corestore and the two Hyperswarms.
 * - b4a, secretbox: packages from the caller.
 * - load(): the saved `{ accounts }` object or null; save(state): persist it.
 * - onChange({ address, changed }): entries that won the merge.
 */
export class AccountSyncLog {
  #store
  #swarm
  #chatSwarm
  #b4a
  #secretbox
  #load
  #save
  #now
  #refreshDelays
  #onChange
  #accounts = new Map()
  #streams = new Set()

  constructor(options) {
    this.#store = options.store
    this.#swarm = options.swarm
    this.#chatSwarm = options.chatSwarm
    this.#b4a = options.b4a
    this.#secretbox = options.secretbox
    this.#load = options.load || (() => null)
    this.#save = options.save || (() => {})
    this.#now = options.now || Date.now
    this.#refreshDelays = options.refreshDelays || DEFAULT_REFRESH_DELAYS
    this.#onChange = options.onChange || (() => {})
  }

  async start() {
    for (const [address, record] of Object.entries(this.#loadRecords())) {
      await this.#activate(address, record)
    }
  }

  async stop() {
    for (const account of this.#accounts.values()) {
      clearTimeout(account.scanTimer)
      account.scanTimer = null
      this.#clearRefresh(account)
    }
    this.#streams.clear()
    this.#onChange = () => {}
  }

  has(addressInput) {
    return this.#accounts.has(String(addressInput || '').toLowerCase())
  }

  hasAccounts() {
    return this.#accounts.size > 0
  }

  addresses() {
    return [...this.#accounts.keys()]
  }

  /** deviceId of this device's log; entries from other devices differ. */
  deviceIdFor(addressInput) {
    return this.#accounts.get(String(addressInput || '').toLowerCase())
      ?.deviceId
  }

  /** Content hash (by kind:id) of what this device last published. */
  getPublished(addressInput) {
    return new Map(this.#requireAccount(addressInput).published)
  }

  setPublished(addressInput, published) {
    this.#requireAccount(addressInput).published = new Map(published)
    this.#persist()
  }

  /** Per-device choice to keep a local copy of every file in the list. */
  keepsAllFiles(addressInput) {
    return (
      this.#accounts.get(String(addressInput || '').toLowerCase())
        ?.keepAllFiles === true
    )
  }

  setKeepAllFiles(addressInput, enabled) {
    this.#requireAccount(addressInput).keepAllFiles = enabled === true
    this.#persist()
  }

  /** Starts syncing an account; registering the same key again is a no-op. */
  async register(addressInput, syncKeyInput) {
    const address = normalizeAccountAddress(addressInput)
    const syncKey = normalizeSyncKey(syncKeyInput)
    const existing = this.#accounts.get(address)
    if (existing) {
      if (existing.syncKey !== syncKey) {
        throw new AccountSyncError(
          'a different sync key is already registered for this account'
        )
      }
      return this.status(address)
    }
    await this.#activate(address, { syncKey, writerCoreKeys: [] })
    this.#persist()
    this.#broadcastHello(address)
    return this.status(address)
  }

  /** Stops syncing and forgets the key; data already applied stays. */
  async unregister(addressInput) {
    const address = normalizeAccountAddress(addressInput)
    const account = this.#accounts.get(address)
    if (!account) return { registered: false }
    clearTimeout(account.scanTimer)
    this.#clearRefresh(account)
    this.#accounts.delete(address)
    this.#persist()
    for (const keyHex of account.dialedPeers) {
      try {
        this.#swarm?.leavePeer?.(this.#b4a.from(keyHex, 'hex'))
      } catch {}
    }
    this.#swarm?.leave?.(account.topic)?.catch?.(() => {})
    this.#chatSwarm?.leave?.(account.helloTopic)?.catch?.(() => {})
    await Promise.allSettled(
      [...account.cores.values()].map(core => core.close())
    )
    return { registered: false }
  }

  status(addressInput) {
    const account = this.#accounts.get(String(addressInput || '').toLowerCase())
    if (!account) return { registered: false }
    return {
      registered: true,
      topic: bytesToHex(account.topic),
      deviceId: account.deviceId,
      writerCores: account.cores.size,
      devices: this.#activeDevices(account),
      keepAllFiles: account.keepAllFiles,
      entries: [...account.state.values()].filter(entry => !entry.deleted)
        .length,
    }
  }

  #activeDevices(account) {
    const now = this.#now()
    let devices = 1
    for (const [key, seenAt] of account.lastSeen) {
      if (key !== account.deviceId && now - seenAt < DEVICE_ACTIVE_MS) {
        devices += 1
      }
    }
    return devices
  }

  /** Current entries (tombstones left out), optionally of one kind. */
  list(addressInput, { kind } = {}) {
    const account = this.#requireAccount(addressInput)
    return [...account.state.values()].filter(
      entry => !entry.deleted && (!kind || entry.kind === kind)
    )
  }

  /** The entry that won the merge for one record, tombstones included. */
  current(addressInput, kind, id) {
    return this.#requireAccount(addressInput).state.get(`${kind}:${id}`) || null
  }

  /**
   * Appends an entry written by this device; `deleted` writes a tombstone.
   * `yielding` writes one that loses to every entry the account already has,
   * also those that arrive later: used for what a guest brought along.
   */
  async append(
    addressInput,
    { kind, id, data = null, deleted = false, yielding = false }
  ) {
    const account = this.#requireAccount(addressInput)
    const updatedAt = yielding
      ? YIELDING_UPDATED_AT
      : Math.max(this.#now(), account.maxUpdatedAt + 1)
    const envelope = sealAccountEntry(
      { kind, id, deviceId: account.deviceId, updatedAt, deleted, data },
      account.syncKey,
      this.#secretbox
    )
    await account.localCore.append(envelope)
    await this.#scan(account)
    return account.state.get(`${kind}:${id}`)
  }

  /** A chat swarm stream: announce every account to it. */
  attachStream(stream) {
    this.#streams.add(stream)
    const detach = () => this.#streams.delete(stream)
    stream.on?.('close', detach)
    stream.on?.('error', detach)
    for (const address of this.#accounts.keys()) {
      this.#sendHello(stream, address)
    }
  }

  /** Handles a chat swarm message; returns true for an account-hello. */
  async handleMessage(_stream, message) {
    if (message?.type !== ACCOUNT_HELLO_TYPE) return false
    for (const [address, account] of this.#accounts) {
      const hello = openAccountEntry(
        message.envelope,
        account.syncKey,
        this.#secretbox
      )
      if (!hello || hello.kind !== 'hello') continue
      account.heardDevice = true
      if (CORE_KEY_REGEX.test(hello.deviceId)) {
        account.lastSeen.set(hello.deviceId, this.#now())
      }
      this.#dialPeer(account, String(hello.data?.appPublicKey || ''))
      const keys = Array.isArray(hello.data?.writerCoreKeys)
        ? hello.data.writerCoreKeys
        : []
      let learned = false
      for (const key of keys.slice(0, MAX_WRITER_CORES)) {
        if (await this.#openRemote(account, String(key))) learned = true
      }
      this.#persist()
      if (learned) {
        // Announce again so devices linked only through this one meet too.
        this.#broadcastHello(address)
      }
      this.#scheduleScan(address)
      break
    }
    return true
  }

  #appPublicKeyHex() {
    const key = this.#swarm?.keyPair?.publicKey
    return key ? this.#b4a.toString(key, 'hex') : ''
  }

  // Discovery runs on the chat swarm but the log replicates on the file
  // swarm, whose connection can come minutes later on a cold start: dial the
  // other device's file swarm key from its hello directly.
  #dialPeer(account, keyHex) {
    if (!CORE_KEY_REGEX.test(keyHex) || keyHex === this.#appPublicKeyHex()) {
      return
    }
    if (account.dialedPeers.has(keyHex) || !this.#swarm?.joinPeer) return
    account.dialedPeers.add(keyHex)
    try {
      this.#swarm.joinPeer(this.#b4a.from(keyHex, 'hex'))
    } catch {
      account.dialedPeers.delete(keyHex)
    }
  }

  #requireAccount(addressInput) {
    const account = this.#accounts.get(normalizeAccountAddress(addressInput))
    if (!account) throw new AccountSyncError('account sync is not registered')
    return account
  }

  #loadRecords() {
    const records = {}
    let parsed = null
    try {
      parsed = this.#load()
    } catch {
      parsed = null
    }
    for (const [address, record] of Object.entries(parsed?.accounts || {})) {
      if (!ADDRESS_REGEX.test(address)) continue
      if (!SYNC_KEY_REGEX.test(String(record?.syncKey || ''))) continue
      records[address] = {
        syncKey: record.syncKey,
        published: Object.fromEntries(
          Object.entries(record.published || {}).filter(
            ([key, hash]) => key && typeof hash === 'string'
          )
        ),
        keepAllFiles: record.keepAllFiles === true,
        deviceNonce: NONCE_REGEX.test(String(record.deviceNonce || ''))
          ? record.deviceNonce
          : '',
        writerCoreKeys: (record.writerCoreKeys || []).filter(key =>
          CORE_KEY_REGEX.test(String(key))
        ),
        lastSeen: Object.fromEntries(
          Object.entries(record.lastSeen || {}).filter(
            ([key, seenAt]) =>
              CORE_KEY_REGEX.test(key) && Number.isFinite(seenAt)
          )
        ),
      }
    }
    return records
  }

  #persist() {
    const accounts = {}
    for (const [address, account] of this.#accounts) {
      accounts[address] = {
        syncKey: account.syncKey,
        deviceNonce: account.deviceNonce,
        keepAllFiles: account.keepAllFiles,
        published: Object.fromEntries(account.published),
        writerCoreKeys: [...account.cores.keys()].filter(
          key => key !== account.deviceId
        ),
        lastSeen: Object.fromEntries(account.lastSeen),
      }
    }
    this.#save({ version: 1, accounts })
  }

  async #activate(address, record) {
    // The Corestore primary key is shared, so a fixed name would give every
    // device the same core. A per-device nonce keeps each log single-writer.
    const deviceNonce =
      record.deviceNonce || bytesToHex(nodeCrypto.randomBytes(16))
    const namespace = this.#store.namespace(`account-sync-${address}`)
    const localCore = namespace.get({
      name: `log-${deviceNonce}`,
      valueEncoding: 'json',
    })
    await localCore.ready()
    const deviceId = this.#b4a.toString(localCore.key, 'hex')
    const { topic, helloTopic } = accountSyncTopics(record.syncKey)
    const account = {
      address,
      syncKey: record.syncKey,
      deviceNonce,
      published: new Map(Object.entries(record.published || {})),
      keepAllFiles: record.keepAllFiles === true,
      lastSeen: new Map(Object.entries(record.lastSeen || {})),
      topic: this.#b4a.from(topic),
      helloTopic: this.#b4a.from(helloTopic),
      namespace,
      localCore,
      deviceId,
      cores: new Map([[deviceId, localCore]]),
      scanned: new Map(),
      state: new Map(),
      maxUpdatedAt: 0,
      scanning: Promise.resolve(),
      scanTimer: null,
      dialedPeers: new Set(),
      heardDevice: false,
      refreshTimer: null,
    }
    this.#accounts.set(address, account)
    this.#watch(account, localCore)
    for (const key of record.writerCoreKeys) {
      await this.#openRemote(account, key)
    }
    await this.#scan(account)
    this.#join(account)
  }

  #join(account) {
    // Devices find each other only through these two topics, so they are not
    // queued behind hundreds of channels (topicQueue.js; the mobile core has no
    // queue and ignores this).
    const options = { server: true, client: true, priority: true }
    this.#swarm?.join?.(account.topic, options)
    const discovery = this.#chatSwarm?.join?.(account.helloTopic, options)
    this.#scheduleRefresh(account, discovery)
  }

  // discovery.md §4: if the first lookup misses the other device's announce,
  // Hyperswarm looks again only after ten minutes. Look the hello topic up
  // again at the channel join delays until another device says hello.
  #scheduleRefresh(account, discovery) {
    if (!discovery) return
    let step = 0
    const next = () => {
      const delay = this.#refreshDelays[step++]
      if (delay === undefined) return
      const previous = step > 1 ? this.#refreshDelays[step - 2] : 0
      account.refreshTimer = setTimeout(() => {
        account.refreshTimer = null
        if (this.#accounts.get(account.address) !== account) return
        if (account.heardDevice) return
        freshLookup(discovery)
        next()
      }, delay - previous)
      account.refreshTimer.unref?.()
    }
    next()
  }

  #clearRefresh(account) {
    clearTimeout(account.refreshTimer)
    account.refreshTimer = null
  }

  async #openRemote(account, keyHex) {
    if (!CORE_KEY_REGEX.test(keyHex) || account.cores.has(keyHex)) return false
    if (account.cores.size >= MAX_WRITER_CORES) return false
    const core = account.namespace.get({
      key: this.#b4a.from(keyHex, 'hex'),
      valueEncoding: 'json',
    })
    await core.ready()
    account.cores.set(keyHex, core)
    this.#watch(account, core)
    return true
  }

  #watch(account, core) {
    const rescan = () => this.#scheduleScan(account.address)
    core.on('append', rescan)
    core.on('download', rescan)
    if (core.writable === false) core.download({ start: 0, end: -1 })
  }

  // Replication fires `download` once per block; scan what arrived in a
  // short window as one batch so one change event covers many entries.
  #scheduleScan(address) {
    const account = this.#accounts.get(address)
    if (!account || account.scanTimer) return
    account.scanTimer = setTimeout(() => {
      account.scanTimer = null
      if (this.#accounts.get(address) !== account) return
      this.#scan(account).catch(() => {})
    }, SCAN_BATCH_DELAY_MS)
    account.scanTimer.unref?.()
  }

  #scan(account) {
    // A failed scan must not block the next one: each scan starts from a
    // settled chain, and only its own caller sees its error.
    const scan = account.scanning
      .catch(() => {})
      .then(() => this.#scanNow(account))
    account.scanning = scan
    return scan
  }

  async #scanNow(account) {
    const changed = []
    for (const [coreKey, core] of account.cores) {
      let index = account.scanned.get(coreKey) || 0
      for (; index < core.length; index++) {
        let block
        try {
          block = await core.get(index, { wait: false })
        } catch {
          break
        }
        if (block == null) break
        const entry = openAccountEntry(block, account.syncKey, this.#secretbox)
        if (!entry || entry.kind === 'hello') continue
        account.maxUpdatedAt = Math.max(account.maxUpdatedAt, entry.updatedAt)
        const key = `${entry.kind}:${entry.id}`
        const current = account.state.get(key)
        if (!current || compareAccountEntries(entry, current) > 0) {
          account.state.set(key, entry)
          changed.push(entry)
        }
      }
      account.scanned.set(coreKey, index)
    }
    if (changed.length > 0) {
      // The merge is done; a throwing listener must not fail the scan.
      try {
        this.#onChange({ address: account.address, changed })
      } catch {}
    }
  }

  #broadcastHello(address) {
    for (const stream of this.#streams) this.#sendHello(stream, address)
  }

  #sendHello(stream, address) {
    const account = this.#accounts.get(address)
    if (!account) return
    const envelope = sealAccountEntry(
      {
        kind: 'hello',
        id: 'writers',
        deviceId: account.deviceId,
        updatedAt: this.#now(),
        data: {
          writerCoreKeys: [...account.cores.keys()],
          // File swarm key: the other device dials it directly.
          appPublicKey: this.#appPublicKeyHex(),
        },
      },
      account.syncKey,
      this.#secretbox
    )
    try {
      stream.write(
        this.#b4a.from(
          `${JSON.stringify({ v: 2, type: ACCOUNT_HELLO_TYPE, envelope })}\n`
        )
      )
    } catch {
      this.#streams.delete(stream)
    }
  }
}
