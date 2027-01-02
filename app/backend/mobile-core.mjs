import { randomBytes } from 'node:crypto'
import b4a from 'b4a'
import Corestore from 'corestore'
import Hyperdrive from 'hyperdrive'
import Hyperswarm from 'hyperswarm'
import c from 'compact-encoding'
import Protomux from 'protomux'
import { importer } from 'ipfs-unixfs-importer'
import { CID } from 'multiformats/cid'
import {
  countConnectionPaths,
  logConnectionPath,
} from '../../server/src/core/connectionPath.js'
import { freshLookup } from '../../server/src/core/topicRefresh.js'
import { getPathBaseName } from '../../server/src/core/displayPath.js'
import {
  countChannelPeers,
  countNodesWithEntry,
} from '../../server/src/core/channelPeers.js'
import {
  RANDOM_PUNCH_INTERVAL,
  allowRandomPunches,
} from '../../server/src/core/randomPunch.js'
import { isDhtOnline } from '../../server/src/core/networkStatus.js'
import {
  freeDriveEntry,
  storedBytesExcept,
} from '../../server/src/core/driveSpace.js'
import { buildDirectory } from '../../server/src/core/unixfsDirectory.js'
import {
  VoiceRoutes,
  checkVoiceFrame,
  voiceEvent,
  voiceFrame,
} from '../../server/src/core/voiceRouting.js'
import { keepUnrecognizedRecords } from '../../server/src/core/keepUnrecognized.js'
import { resolveDistribution, storeReceivedFileName } from './storeFileName.mjs'
import {
  planFileMoves,
  planFolderRename,
  planFolderShare,
  sanitizeLibraryName,
} from './file-library.mjs'
import {
  MAX_DIRECTORY_BLOCK_BYTES,
  isDagPbCid,
  listFolderFiles,
  matchesDagPbCid,
} from './folder-links.mjs'
import {
  QUICK_SEND_KIND,
  QUICK_SEND_RECEIVED_FILE,
  QuickSendError,
  buildQuickSendData,
  isQuickSendId,
  newQuickSendId,
  pageQuickSendItems,
  parseAutoReceived,
  serializeAutoReceived,
  shouldAutoReceive,
  toQuickSendItem,
} from '../../server/src/core/quickSend.js'
import {
  chatSwarmSeed,
  fileSwarmSeed,
} from '../../server/src/core/swarmKeys.js'
import {
  ACCOUNT_HELLO_TYPE,
  AccountSyncLog,
} from '../../server/src/core/accountSyncLog.js'
import {
  GOMOKU_MAX_PARALLEL,
  GomokuError,
  GomokuMatch,
} from '../../server/src/core/gomokuMatch.js'
import nacl from 'tweetnacl'
import {
  CHANNEL_MESSAGE_LIMIT,
  CHANNEL_PRESENCE_HEARTBEAT_MS,
  CHANNEL_PRESENCE_TIMEOUT_MS,
  CHANNELS_FILE,
  MAX_CHANNEL_FRAME_BYTES,
  MAX_CHANNEL_SCOPE_TOPICS_PER_FRAME,
  buildChannelHelloMessages,
  chunkChannelScopeTopics,
  consumeChannelFrames,
  createChannelProofChallenge,
  createChannelRecord,
  formatChannelForResponse,
  normalizeChannelRemark,
  normalizeChannelId,
  normalizeChannelKey,
  normalizeChannelPresenceAddress,
  normalizeChannelPresenceAvatar,
  normalizeChannelPresenceDisplayName,
  normalizeChannelProofChallenge,
  normalizeChannelRecord,
  normalizeChannelScopeTopics,
  sortChannelMessages,
  uniqueStrings,
} from './channel-protocol.mjs'
import {
  channelTopics,
  channelWriterKeyPair,
  createChannelProof,
  resolveChannelHandle,
  verifyChannelProof,
} from './channel-keys-v2.mjs'
import {
  SIGNED_TS_FUTURE_LIMIT_MS,
  buildSignedEntry,
  isSignedEntry,
  readSignedMessageEntry,
  readSignedProfileEntry,
  signedProfileError,
  signedMessageError,
} from './channel-signed-entry.mjs'
import {
  createSignedPresenceFrame,
  readSignedPresenceFrame,
  presenceSession,
  signedPresenceError,
} from './channel-signed-presence.mjs'
import { canonicalJson } from '../shared/canonical-json.mjs'
import { parseMostLinkQuery } from '../shared/form-urlencoded.mjs'
import { verifySignedEnvelope } from './chat-signatures-v2.mjs'
import {
  buildSessionFrame,
  isSessionFrame,
  isV2Frame,
  parseSessionFeatures,
  sharedFeatures,
} from './channel-session.mjs'
import {
  attachCidDriveChannel,
  cidDriveName,
  fileTopic,
  wantKeyFor,
} from './cid-drive-exchange.mjs'
import { normalizeOwnerAddress } from '../../server/src/core/ownerMetadata.js'
import {
  LOCAL_ACCOUNT,
  claimItem,
  itemSettings,
  mergeGuestItem,
  normalizeItemAccounts,
  ownsItem,
  releaseItem,
} from './account-items.mjs'
import {
  getExpiredExports,
  isPathInsideDirectory,
  getInternalHoldingCleanupPaths,
  getStrayDownloadPaths,
  removeHoldingRecord,
} from './holding-records.mjs'

const fs =
  typeof globalThis.Bare === 'undefined'
    ? (await import('node:fs')).default
    : (await import('bare-fs')).default
const path =
  typeof globalThis.Bare === 'undefined'
    ? (await import('node:path')).default
    : (await import('bare-path')).default

const RuntimeURL =
  typeof globalThis.Bare === 'undefined'
    ? globalThis.URL
    : (await import('bare-url')).default

const GLOBAL_SHARED_SEED_STRING = 'most-box-global-shared-seed-v1'
const MAX_PEERS = 64
// Largest file a download accepts, by the size the seed declares; same as
// the desktop default (server/src/config.js MAX_FILE_SIZE). This bounds what
// one bad seed can make the phone receive in one attempt (F2).
export const MAX_DOWNLOAD_FILE_BYTES = 10 * 1024 * 1024 * 1024
// Same as the desktop engine (server/src/config.js MAX_PARALLEL_CONNECTS).
const MAX_PARALLEL_CONNECTS = 16
const CONNECTION_TIMEOUT = 120000
// How long a download looks for a seed: 60 s, the time limit for the "no
// online seed" message (AGENTS.md) and the desktop default. With 30 s a phone
// on cellular gave up on 10/30 downloads from a seed behind home NAT, finding
// it only later (2026-12-07, docs/validation-status.md).
const DOWNLOAD_DISCOVERY_TIMEOUT = 60000
const HOLDING_RESTORE_DEADLINE = 20000
const NETWORK_CHANGE_PROBE_MS = 2000
const REDIAL_WINDOW_MS = 30000
const STREAM_READ_TIMEOUT = 10000
// Times a stalled seed is tried again in one download (a stall may only be a
// dropped connection); same value as the desktop SOURCE_STALL_RETRIES.
const SOURCE_STALL_RETRIES = 3
const FILE_WRITE_CHUNK_SIZE = 64 * 1024
// Smallest chunk the importer splits files into; a dag-pb file is larger.
const FILE_CHUNK_BYTES = 256 * 1024
// Errors that mean no seed could deliver a file. In a folder the other files
// go on; anything else (disk full, cancelled) stops the folder.
const NO_USABLE_SEED_CODES = new Set([
  'NO_SEED',
  'CID_MISMATCH',
  'SOURCE_STALLED',
])
const DOWNLOAD_POLL_INTERVAL_MIN = 500
const DOWNLOAD_POLL_INTERVAL_MAX = 2000
const DRIVE_UPDATE_INTERVAL = 2000
// Re-run the DHT lookup for a topic this often while a download has no source.
const TOPIC_LOOKUP_INTERVAL = 5000
// docs/protocol/v2/discovery.md §4; same as server/src/config.js.
const CHANNEL_JOIN_REFRESH_DELAYS = [5000, 15000, 30000, 60000]
const PROGRESS_THROTTLE = 500
const MAX_FILE_NAME_LENGTH = 180
const HOLDINGS_FILE = 'node-holdings.json'
const ACCOUNT_SYNC_FILE = 'account-sync.json'
// Batch local changes (several channel or holding writes in a row) into one
// account log update.
const ACCOUNT_SYNC_RECONCILE_DELAY = 1000
// "Keep all my files": retry files whose seeds were offline after this long.
const KEEP_ALL_FILES_RETRY_MS = 10 * 60 * 1000
// A channel that found no peers is not looked up again on every closing
// connection for this long (docs/protocol/v2/discovery.md §4).
const CHANNEL_QUIET_REFRESH_INTERVAL = 10 * 60 * 1000
const TRANSFERS_FILE = 'transfers.json'
// Account files the user deleted on this device: "keep all my files" leaves
// them alone until the user downloads one again. Local only, never synced.
const KEEP_ALL_SKIPPED_FILE = 'keep-all-skipped.json'
// Only a node that has the content announces itself. A node still looking for
// it would show up as a seed, and on cellular the one hole punch allowed at a
// time could be spent on it instead of a real seed.
const SEED_JOIN_OPTIONS = Object.freeze({ server: true, client: true })
const LOOKUP_JOIN_OPTIONS = Object.freeze({ server: false, client: true })

const SWARM_BOOTSTRAP = [
  '88.99.3.86@node1.hyperdht.org:49737',
  '142.93.90.113@node2.hyperdht.org:49737',
  '138.68.147.8@node3.hyperdht.org:49737',
]

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const HEX_64_REGEX = /^[0-9a-f]{64}$/
// channel-keys.md §5: writer core keys accepted per channel from one hello.
const MAX_HELLO_WRITER_CORE_KEYS = 256

function createId(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

function nowIso() {
  return new Date().toISOString()
}

function createDummyBlockstore() {
  return {
    put: async (key, _value) => key,
    get: async () => {
      throw new Error('CID calculation blockstore is write-only')
    },
    has: async () => false,
  }
}

function ensureDirectory(dir) {
  if (!dir) return
  fs.mkdirSync(dir, { recursive: true })
}

function safeUnlink(filePath) {
  try {
    fs.unlinkSync(filePath)
  } catch {}
}

function safeRm(filePath) {
  try {
    fs.rmSync(filePath, { force: true })
  } catch {
    safeUnlink(filePath)
  }
}

function fileExists(filePath) {
  try {
    return Boolean(filePath) && fs.statSync(filePath).isFile()
  } catch {
    return false
  }
}

// This node's secret (channel-keys §6.1): it names the node's own CID drives
// and writer cores; losing it equals losing that data, so it lives with the
// store.
const NODE_SECRET_FILE = 'node-secret'

function loadOrCreateNodeSecret(storagePath) {
  const filePath = path.join(storagePath, NODE_SECRET_FILE)
  try {
    const existing = b4a.from(fs.readFileSync(filePath, 'utf8').trim(), 'hex')
    if (existing.byteLength === 32) return existing
  } catch {}
  const secret = randomBytes(32)
  atomicWrite(filePath, b4a.toString(secret, 'hex'))
  return secret
}

// Keeps an ascending array sorted; new channel ts are usually the largest.
function insertSorted(values, value) {
  let low = 0
  let high = values.length
  while (low < high) {
    const mid = (low + high) >> 1
    if (values[mid] <= value) low = mid + 1
    else high = mid
  }
  values.splice(low, 0, value)
}

function atomicWrite(filePath, data) {
  const tmpPath = `${filePath}.tmp`
  fs.writeFileSync(tmpPath, data, 'utf8')
  fs.renameSync(tmpPath, filePath)
}

function sanitizeFilename(name) {
  const text = String(name || '').trim()
  const cleaned = text
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .replace(/\s+/g, ' ')
    .slice(0, MAX_FILE_NAME_LENGTH)
    .trim()
  return cleaned || 'mostbox-file'
}

function noSeedError() {
  const error = new Error('No online seed was found for this CID')
  error.code = 'NO_SEED'
  return error
}

function parseLinkUrl(value) {
  try {
    return new RuntimeURL(value)
  } catch {
    try {
      return new RuntimeURL(value, 'https://most.box/')
    } catch {
      return null
    }
  }
}

function extractTailTarget(value) {
  const url = parseLinkUrl(value)
  if (!url) return value

  if (
    url.protocol === 'most:' &&
    (!url.pathname || /^\/+$/u.test(url.pathname))
  ) {
    return `${url.hostname}${url.search}`
  }

  const pathName = url.search ? url.pathname.replace(/\/+$/u, '') : url.pathname
  const tailPath = pathName.split('/').filter(Boolean).at(-1) || ''

  return `${tailPath}${url.search}`
}

export function splitMostLink(link) {
  const value = String(link || '').trim()
  if (!value) throw new Error('Share link or CID is required')

  const tailTarget = extractTailTarget(value)
  const queryIndex = tailTarget.indexOf('?')
  const cid = queryIndex === -1 ? tailTarget : tailTarget.slice(0, queryIndex)
  const query = parseMostLinkQuery(
    queryIndex === -1 ? '' : tailTarget.slice(queryIndex + 1)
  )
  if (query.unsupportedParam !== null) {
    throw new Error('Share links only support the filename query')
  }

  return {
    cid,
    fileName: sanitizeLibraryName(query.fileName || cid),
  }
}

function getCidInfo(cid) {
  let parsed
  try {
    parsed = CID.parse(String(cid || ''))
  } catch {
    throw new Error('Invalid CID format')
  }

  if (parsed.version !== 1) {
    throw new Error('CID v1 required')
  }

  const digest = b4a.from(parsed.multihash.digest)
  if (digest.byteLength !== 32) {
    throw new Error('CID digest must be 32 bytes')
  }

  const topic = fileTopic(digest)
  return {
    cid: parsed.toString(),
    topic,
    topicHex: b4a.toString(topic, 'hex'),
    wantKey: wantKeyFor(digest),
  }
}

function buildMostLink(cid, fileName) {
  const cleanName = String(fileName || '').trim()
  if (!cleanName) return `most://${cid}`
  return `most://${cid}?filename=${encodeURIComponent(cleanName)}`
}

function normalizeFileUri(uri) {
  const value = String(uri || '').trim()
  if (value.startsWith('file://')) {
    return decodeURIComponent(value.slice('file://'.length))
  }
  return value
}

export async function calculateCid(input, onProgress) {
  const blockstore = createDummyBlockstore()
  let rootCid = null
  let size = 0
  let content

  if (input.buffer) {
    size = input.buffer.byteLength
    content = [input.buffer]
  } else if (input.filePath) {
    const filePath = normalizeFileUri(input.filePath)
    const stat = fs.statSync(filePath)
    size = stat.size || 0
    content = fs.createReadStream(filePath)
  } else if (input.stream) {
    content = input.stream
  } else {
    throw new Error('File content is required')
  }

  async function* trackedContent() {
    let loaded = 0
    let lastProgressAt = 0
    for await (const chunk of content) {
      loaded += chunk.byteLength
      const now = Date.now()
      if (
        onProgress &&
        (now - lastProgressAt >= PROGRESS_THROTTLE || loaded === size)
      ) {
        lastProgressAt = now
        onProgress(loaded, size)
      }
      yield chunk
    }
  }

  for await (const entry of importer(
    [
      {
        path: 'file',
        content: onProgress ? trackedContent() : content,
      },
    ],
    blockstore,
    {
      cidVersion: 1,
      rawLeaves: true,
      wrapWithDirectory: false,
    }
  )) {
    rootCid = entry.cid
  }

  if (!rootCid) {
    throw new Error('Failed to calculate CID: no root CID generated')
  }

  return {
    cid: rootCid.toString(),
    size,
  }
}

async function writeBufferToDrive(drive, driveKey, buffer) {
  const ws = drive.createWriteStream(driveKey)

  await new Promise((resolve, reject) => {
    let offset = 0
    let settled = false

    const fail = err => {
      if (settled) return
      settled = true
      ws.destroy(err)
      reject(err)
    }

    const writeMore = () => {
      try {
        while (offset < buffer.byteLength) {
          const chunk = buffer.subarray(offset, offset + FILE_WRITE_CHUNK_SIZE)
          offset += chunk.byteLength
          if (!ws.write(chunk)) {
            ws.once('drain', writeMore)
            return
          }
        }
        ws.end()
      } catch (err) {
        fail(err)
      }
    }

    ws.on('finish', () => {
      if (settled) return
      settled = true
      resolve()
    })
    ws.on('error', fail)
    writeMore()
  })
}

async function pipeFileToDrive(filePath, drive, driveKey) {
  const rs = fs.createReadStream(normalizeFileUri(filePath))
  const ws = drive.createWriteStream(driveKey)

  await new Promise((resolve, reject) => {
    let settled = false
    const fail = err => {
      if (settled) return
      settled = true
      rs.destroy(err)
      ws.destroy(err)
      reject(err)
    }
    const complete = () => {
      if (settled) return
      settled = true
      resolve()
    }

    rs.pipe(ws)
    rs.on('error', fail)
    ws.on('error', fail)
    ws.on('finish', complete)
  })
}

async function pipeDriveToFile(stream, targetPath, options = {}) {
  ensureDirectory(path.dirname(targetPath))
  const ws = fs.createWriteStream(targetPath, {
    flags: options.append ? 'a' : 'w',
  })
  const timeout = options.timeout ?? STREAM_READ_TIMEOUT
  const onProgress = options.onProgress || (() => {})

  await new Promise((resolve, reject) => {
    let settled = false
    let loaded = 0
    let lastProgressAt = 0
    let readTimer = null

    const clearReadTimer = () => {
      if (readTimer) {
        clearTimeout(readTimer)
        readTimer = null
      }
    }

    const fail = err => {
      if (settled) return
      settled = true
      clearReadTimer()
      stream.destroy(err)
      ws.destroy(err)
      reject(err)
    }

    const complete = () => {
      if (settled) return
      settled = true
      clearReadTimer()
      resolve()
    }

    const resetReadTimer = () => {
      clearReadTimer()
      if (timeout > 0) {
        readTimer = setTimeout(() => {
          const stalled = new Error(
            `Download stalled: no data received for ${timeout / 1000}s`
          )
          stalled.code = 'SOURCE_STALLED'
          fail(stalled)
        }, timeout)
      }
    }

    resetReadTimer()

    stream.on('data', chunk => {
      resetReadTimer()
      loaded += chunk.byteLength
      const now = Date.now()
      if (now - lastProgressAt > PROGRESS_THROTTLE) {
        lastProgressAt = now
        try {
          onProgress(loaded)
        } catch (err) {
          fail(err)
        }
      }
    })

    stream.pipe(ws)
    stream.on('error', fail)
    ws.on('error', fail)
    ws.on('finish', complete)
  })
}

function uniqueSavePath(downloadPath, fileName) {
  const cleanName = sanitizeFilename(fileName)
  const ext = path.extname(cleanName)
  const base = ext ? cleanName.slice(0, -ext.length) : cleanName
  let candidate = path.join(downloadPath, cleanName)
  let index = 1

  while (fs.existsSync(candidate)) {
    candidate = path.join(downloadPath, `${base}-${index}${ext}`)
    index += 1
  }

  return candidate
}

function idleGomokuState() {
  return {
    status: 'idle',
    mode: 'normal',
    endReason: null,
    lobbyPeers: 0,
    messages: [],
    game: null,
  }
}

export class MobileP2PCore {
  #storagePath
  #downloadPath
  #send
  #store = null
  #swarm = null
  #chatSwarm = null
  #drives = new Map()
  #drivePromises = new Map()
  #discoveries = new Map()
  #cancelledDownloads = new Set()
  // Folder transfer id -> id of the file it is downloading now.
  #folderChildIds = new Map()
  #folderInspections = new Map()
  #lastNetworkOnline = true
  // CID -> { path, size, usedAt } of the files made by exportHolding.
  #exports = new Map()
  #runningExports = new Map()
  // Copies saved by older versions that another app may be reading now.
  #lentCopies = new Set()
  #channels = []
  #channelCores = new Map()
  #channelHistoryIndex = new Map()
  #channelCoresOpening = new Set()
  #channelLocalCoreKey = new Map()
  // Accounts that signed entries in this node's writer core, per channel: the
  // mobile counterpart of the desktop's local channel members (hello
  // memberAddresses, channel-keys §5).
  #channelLocalMembers = new Map()
  #channelDiscoveries = new Map()
  #channelChatDiscoveries = new Map()
  #channelPeers = new Map()
  #channelRefreshTimers = new Set()
  #channelRefreshActive = new Set()
  // channelKey -> time until which peer loss does not refresh it.
  #channelQuietUntil = new Map()
  #channelStreams = new Map()
  #channelMessageCache = new Map()
  #channelMessageQueues = new Map()
  #channelPresenceSessions = new Map()
  #channelPresenceProfiles = new Map()
  #channelPresenceSweepTimer = null
  #voiceRoutes = new VoiceRoutes()
  #channelPresenceTimeoutMs
  #channelPresenceSweepMs
  #holdings = []
  #seedStates = new Map()
  #transfers = []
  #activeDownloadCids = new Set()
  #cidDriveSecret = null
  #cidDrivePeers = new Set()
  #cidDriveOffers = new Map()
  #cidDriveWants = new Map()
  #cidDriveOfferWaiters = new Set()
  #logs = []
  #accountSync = null
  // Random-match Gomoku (docs/protocol/v2/gomoku.md): created on the first
  // visit to the games page, destroyed when the page or the node stops.
  #gomoku = null
  // Bumped when quick send items change; the app reads the list again.
  #quickSendRevision = 0
  // CIDs quick send is fetching now, so one file is not downloaded twice.
  #quickSendDownloads = new Set()
  // Quick send items this device auto-received (id → sentAt), read lazily.
  #quickSendReceived = null
  #keepAllSkipped = null
  // Whether node-holdings.json was read in full at start.
  #holdingsLoaded = false
  #accountSyncQueue = Promise.resolve()
  #openAccountSyncGate = null
  #accountSyncTimer = null
  #keepAllFilesTimer = null
  #keepAllFilesRun = null
  // The delay asked for while a run was going; null when none was.
  #keepAllFilesAgainDelay = null
  #createSwarm
  #relayThrough = null
  #maxFileSizeBytes = MAX_DOWNLOAD_FILE_BYTES
  // 'store' unless the app says 'direct': store builds save executables
  // with an inert '.1' suffix on every download path.
  #distribution = 'store'
  #chatEnabled = true
  #bootstrap = SWARM_BOOTSTRAP
  #node = {
    status: 'idle',
    peerCount: 0,
    storagePath: '',
    error: '',
  }

  constructor(options = {}) {
    this.#storagePath = normalizeFileUri(options.storagePath || '')
    this.#downloadPath = path.join(this.#storagePath, 'downloads')
    this.#send = options.send || (() => {})
    this.#createSwarm =
      options.createSwarm || (swarmOptions => new Hyperswarm(swarmOptions))
    this.#relayThrough = options.relayThrough || null
    if (
      Number.isFinite(options.maxFileSizeBytes) &&
      options.maxFileSizeBytes > 0
    ) {
      this.#maxFileSizeBytes = options.maxFileSizeBytes
    }
    this.#distribution = resolveDistribution(options.distribution)
    this.#chatEnabled = options.chatEnabled !== false
    this.#bootstrap =
      Array.isArray(options.bootstrap) && options.bootstrap.length > 0
        ? options.bootstrap
        : SWARM_BOOTSTRAP
    this.#channelPresenceTimeoutMs =
      options.channelPresenceTimeoutMs || CHANNEL_PRESENCE_TIMEOUT_MS
    this.#channelPresenceSweepMs =
      options.channelPresenceSweepMs || CHANNEL_PRESENCE_HEARTBEAT_MS
    this.#node.storagePath = this.#storagePath
  }

  getSnapshot() {
    const channels = this.#visibleChannels()
    const visible = new Set(channels.map(channel => channel.channelKey))
    const account = this.#currentAccount()
    return {
      node: {
        ...this.#node,
        peerCount: this.#peerCount(),
        connectionPaths: this.#connectionPaths(),
        networkOnline: this.#networkOnline(),
      },
      holdings: [
        ...this.#visibleHoldings().map(holding =>
          this.#toMobileHolding(holding)
        ),
        // Account file list entries this device does not hold yet: shown
        // with localAvailable false, downloaded by CID when opened.
        ...(this.#accountSync?.addresses() || []).flatMap(address =>
          this.#syncedFiles(address)
        ),
      ],
      transfers: this.#transfers
        .filter(item => !item.account || item.account === account)
        .map(transfer => ({ ...transfer })),
      channels: channels.map(channel => this.#toMobileChannel(channel)),
      channelMessages: this.#snapshotChannelMessages(visible),
      channelPresence: this.#snapshotChannelPresence(visible),
      quickSendRevision: this.#quickSendRevision,
      logs: this.#logs.map(log => ({ ...log })),
    }
  }

  async start() {
    if (this.#node.status === 'ready') return this.getSnapshot()

    this.#node = {
      ...this.#node,
      status: 'starting',
      error: '',
    }
    this.#emitSnapshot()

    if (!this.#storagePath) {
      throw new Error('P2P core storagePath is required')
    }

    ensureDirectory(this.#storagePath)
    ensureDirectory(this.#downloadPath)

    const primaryKey = b4a.alloc(32).fill(GLOBAL_SHARED_SEED_STRING)
    this.#store = new Corestore(this.#storagePath, {
      primaryKey,
      unsafe: true,
    })
    await this.#store.ready()

    this.#cidDriveSecret = loadOrCreateNodeSecret(this.#storagePath)
    this.#swarm = this.#createSwarm({
      seed: fileSwarmSeed(this.#cidDriveSecret),
      maxPeers: MAX_PEERS,
      maxParallel: MAX_PARALLEL_CONNECTS,
      bootstrap: this.#bootstrap,
      firewall: () => false,
      connectionKeepAlive: 5000,
      randomPunchInterval: RANDOM_PUNCH_INTERVAL,
      handshakeTimeout: CONNECTION_TIMEOUT,
      relayThrough: this.#relayThrough,
    })

    allowRandomPunches(this.#swarm)
    this.#swarm.on('connection', conn => {
      conn.once('close', () => this.#refreshChannelsAfterPeerLoss())
      conn.on('error', () => {})
      this.#trackConnectionPath(conn, 'File')
      this.#store.replicate(conn)
      this.#attachCidDrivePeer(conn)
      this.#emitNetworkStatus()
    })
    this.#swarm.on('update', () => this.#emitNetworkStatus())
    this.#swarm.dht?.on?.('network-update', () => this.#emitNetworkStatus())
    this.#reconnectOnNetworkChange(this.#swarm)
    this.#swarm.on('error', err => {
      const message = err && err.message ? err.message : 'Hyperswarm error'
      this.#log('warn', message)
    })

    this.#chatSwarm = this.#createSwarm({
      seed: chatSwarmSeed(this.#cidDriveSecret),
      maxPeers: MAX_PEERS,
      maxParallel: MAX_PARALLEL_CONNECTS,
      bootstrap: this.#bootstrap,
      firewall: () => false,
      connectionKeepAlive: 5000,
      randomPunchInterval: RANDOM_PUNCH_INTERVAL,
      handshakeTimeout: CONNECTION_TIMEOUT,
      relayThrough: this.#relayThrough,
    })

    allowRandomPunches(this.#chatSwarm)
    this.#chatSwarm.on('connection', (conn, info) => {
      conn.once('close', () => this.#refreshChannelsAfterPeerLoss())
      conn.on('error', () => {})
      this.#trackConnectionPath(conn, 'Chat')
      this.#handleChannelConnection(conn, info).catch(() => {})
      this.#emitNetworkStatus()
    })
    this.#chatSwarm.on('update', () => this.#emitNetworkStatus())
    this.#reconnectOnNetworkChange(this.#chatSwarm)
    this.#chatSwarm.on('error', err => {
      const message = err && err.message ? err.message : 'Chat swarm error'
      this.#log('warn', message)
    })

    this.#transfers = this.#loadTransfers()
    this.#holdings = this.#loadHoldings()
    this.#exports.clear()
    this.#lentCopies.clear()
    this.#removeStrayDownloads()
    for (const holding of this.#holdings) {
      this.#seedStates.set(holding.cid, {
        status: 'queued',
        topic: holding.topic,
        driveName: holding.driveName,
      })
    }

    this.#channels = this.#loadChannels()
    for (const channel of this.#channels) {
      await this.#openChannelRuntime(channel)
      await this.#joinChannelDiscoveryTopics(channel)
    }
    this.#startChannelPresenceSweeper()
    await this.#startAccountSync()

    this.#node = {
      ...this.#node,
      status: 'ready',
      error: '',
    }
    this.#openAccountSyncGate?.()
    this.#log('info', 'MostBox P2P core is ready')
    this.#emitSnapshot()

    this.#restoreHoldingsAfterChannels()
    // Built in the background so the first send after start does not read
    // the whole history (4.5 s on a phone with a few hundred messages).
    for (const channel of this.#channels) {
      this.#refreshChannelHistoryIndex(channel.channelKey).catch(() => {})
    }
    return this.getSnapshot()
  }

  // Chat first: every held file is a topic of its own on the file swarm, and
  // restoring them all at start put their announces (and their stale
  // seeders) ahead of the channel lookups. With ~90 held files a phone saw
  // channel history 12.8 s after opening instead of ~3 s (2026-12-07).
  // Seeding resumes once every channel has a replication peer, or after
  // HOLDING_RESTORE_DEADLINE; a download started meanwhile joins its own
  // topic directly.
  #restoreHoldingsAfterChannels() {
    const startedAt = Date.now()
    const swarm = this.#swarm
    const restore = () => {
      if (this.#swarm !== swarm) return
      for (const holding of [...this.#holdings]) {
        if (this.#discoveries.has(holding.cid)) continue
        this.#restoreHolding(holding.cid).catch(err => {
          this.#setSeedState(holding.cid, {
            status: 'error',
            localAvailable: false,
            error: err.message,
          })
        })
      }
      this.#releaseSavedCopies(swarm).catch(err =>
        this.#log('warn', `Failed to release saved copies: ${err.message}`)
      )
    }
    const check = () => {
      if (this.#swarm !== swarm) return
      const ready = this.#channels.every(channel =>
        this.#channelHasReplicationPeer(channel.channelKey)
      )
      if (ready || Date.now() - startedAt >= HOLDING_RESTORE_DEADLINE) {
        restore()
        return
      }
      const timer = setTimeout(check, 500)
      timer.unref?.()
    }
    check()
  }

  async stop() {
    for (const timer of this.#channelRefreshTimers) clearTimeout(timer)
    this.#channelRefreshTimers.clear()
    this.#channelRefreshActive.clear()
    this.#node = { ...this.#node, status: 'stopping' }
    this.#emitSnapshot()
    this.#clearChannelPresenceRuntime()
    this.#voiceRoutes.clear()
    this.leaveGomoku()

    clearTimeout(this.#accountSyncTimer)
    this.#accountSyncTimer = null
    clearTimeout(this.#keepAllFilesTimer)
    this.#keepAllFilesTimer = null
    this.#openAccountSyncGate?.()
    await this.#accountSyncQueue.catch(() => {})
    if (this.#accountSync) {
      await this.#accountSync.stop()
      this.#accountSync = null
    }

    if (this.#swarm) {
      await this.#swarm.destroy()
      this.#swarm = null
    }

    if (this.#chatSwarm) {
      await this.#chatSwarm.destroy()
      this.#chatSwarm = null
    }

    for (const [, coresMap] of this.#channelCores) {
      await Promise.allSettled([...coresMap.values()].map(core => core.close()))
    }
    this.#channelCores.clear()
    this.#channelHistoryIndex.clear()
    this.#channelLocalCoreKey.clear()
    this.#channelLocalMembers.clear()
    this.#channelDiscoveries.clear()
    this.#channelChatDiscoveries.clear()
    this.#channelPeers.clear()
    this.#channelStreams.clear()
    this.#channelMessageCache.clear()
    this.#channelMessageQueues.clear()

    await Promise.allSettled(
      [...this.#drives.values()].map(drive => drive.close())
    )
    this.#drives.clear()
    this.#drivePromises.clear()
    this.#discoveries.clear()
    this.#cidDrivePeers.clear()
    this.#cidDriveOffers.clear()
    this.#cidDriveWants.clear()

    if (this.#store) {
      await this.#store.close()
      this.#store = null
    }

    this.#node = {
      ...this.#node,
      status: 'idle',
      peerCount: 0,
      error: '',
    }
    this.#emitSnapshot()
  }

  listHoldings() {
    return this.getSnapshot().holdings
  }

  listChannels() {
    this.#ensureReady()
    return this.#visibleChannels().map(channel =>
      this.#toMobileChannel(channel)
    )
  }

  async createChannel(input = {}) {
    this.#ensureReady()
    const requestedType = String(input.type || 'public').trim() || 'public'
    const resolved = resolveChannelHandle(input.name || input.channelId)
    if (!resolved) throw new Error('Invalid channel credential or name')
    const existing = this.#channels.find(
      channel => channel.channelKey === resolved.channelKey
    )

    const account = this.#currentAccount()
    if (existing) {
      if (!ownsItem(existing, account)) {
        claimItem(existing, account)
        this.#saveChannels()
      }
      await this.#openChannelRuntime(existing)
      await this.#joinChannelDiscoveryTopics(existing)
      this.#broadcastChannelHello()
      return this.#toMobileChannel(existing)
    }

    const channel = createChannelRecord(resolved, requestedType)
    claimItem(channel, account)
    this.#channels.push(channel)
    await this.#openChannelRuntime(channel)
    await this.#joinChannelDiscoveryTopics(channel)
    this.#saveChannels()
    this.#broadcastChannelHello()
    this.#log('info', `Joined channel ${channel.channelKey}`)
    this.#send('channel.joined', {
      channel: this.#toMobileChannel(channel),
      snapshot: this.getSnapshot(),
    })
    return this.#toMobileChannel(channel)
  }

  async leaveChannel(input = {}) {
    this.#ensureReady()
    const channel = this.#resolveChannel(input.channelName || input.name)
    const channelKey = channel.channelKey
    if (releaseItem(channel, this.#currentAccount())) {
      // Another account on this phone is still in the group.
      this.#saveChannels()
      const snapshot = this.getSnapshot()
      this.#send('channel.left', { channelKey, snapshot })
      return { channelKey, snapshot }
    }
    const coresMap = this.#channelCores.get(channelKey)
    const discoveries = [
      this.#channelDiscoveries.get(channelKey),
      this.#channelChatDiscoveries.get(channelKey),
    ].filter(Boolean)

    for (const discovery of discoveries) {
      try {
        await discovery.destroy?.()
      } catch {}
    }

    if (coresMap) {
      await Promise.allSettled([...coresMap.values()].map(core => core.close()))
    }

    this.#channelDiscoveries.delete(channelKey)
    this.#channelChatDiscoveries.delete(channelKey)
    this.#channelCores.delete(channelKey)
    this.#channelHistoryIndex.delete(channelKey)
    this.#channelLocalCoreKey.delete(channelKey)
    this.#channelLocalMembers.delete(channelKey)
    this.#channelPeers.delete(channelKey)
    this.#channelMessageCache.delete(channelKey)
    this.#clearChannelPresenceForChannel(channelKey)
    this.#channels = this.#channels.filter(
      item => item.channelKey !== channelKey
    )
    this.#saveChannels()
    this.#emitSnapshot()
    this.#send('channel.left', {
      channelKey,
      snapshot: this.getSnapshot(),
    })
    this.#log('info', `Left channel ${channelKey}`)
    return {
      channelKey,
      snapshot: this.getSnapshot(),
    }
  }

  async setChannelRemark(input = {}) {
    this.#ensureReady()
    const channel = this.#resolveChannel(input.channelName || input.name)
    claimItem(channel, this.#currentAccount()).remark = normalizeChannelRemark(
      input.remark
    )
    this.#saveChannels()
    this.#emitSnapshot()
    this.#send('channel.updated', {
      channel: this.#toMobileChannel(channel),
      snapshot: this.getSnapshot(),
    })
    return this.#toMobileChannel(channel)
  }

  async setChannelPinned(input = {}) {
    this.#ensureReady()
    const channel = this.#resolveChannel(input.channelName || input.name)
    claimItem(channel, this.#currentAccount()).pinned = input.pinned === true
    this.#saveChannels()
    this.#emitSnapshot()
    this.#send('channel.updated', {
      channel: this.#toMobileChannel(channel),
      snapshot: this.getSnapshot(),
    })
    return this.#toMobileChannel(channel)
  }

  // How many other nodes hold a message the current account, or the guest, sent
  // from this device; null when this device did not write it.
  async getMessageDelivery({ channelName, messageId }) {
    this.#ensureReady()
    const { channelKey } = this.#resolveChannel(channelName)
    const account = this.#currentAccount()
    const key = `${account}:${messageId}`
    const index = await this.#refreshChannelHistoryIndex(channelKey)
    // A guest does not register for account sync, so the core does not know the
    // address it signs with; the message id alone finds the entry.
    const own =
      account === LOCAL_ACCOUNT
        ? [...index.ownEntries.values()].find(
            ({ entry }) => entry.body?.id === messageId
          )
        : index.ownEntries.get(key)
    const core = this.#channelCores
      .get(channelKey)
      ?.get(this.#channelLocalCoreKey.get(channelKey))
    if (!own || !core) return null
    if (index.delivery.key !== key) index.delivery = { key, nodes: new Set() }
    return countNodesWithEntry(core, own.index, index.delivery.nodes)
  }

  async getChannelMessages(input = {}) {
    this.#ensureReady()
    const channelName =
      typeof input === 'string' ? input : input.channelName || input.name
    const channel = this.#resolveChannel(channelName)
    const limit = typeof input === 'object' ? input.limit : undefined
    const offset = typeof input === 'object' ? input.offset : undefined
    const coresMap = this.#channelCores.get(channel.channelKey)
    if (!coresMap || coresMap.size === 0) {
      throw new Error('Channel runtime is not initialized')
    }

    const allMessages = []
    for (const [coreKeyHex, core] of coresMap) {
      for (let i = 0; i < core.length; i++) {
        try {
          // Only blocks held locally: a writer whose block has not arrived
          // may be offline, and waiting would hang the read.
          const entry = await core.get(i, { wait: false })
          if (entry === null) break
          if (!this.#isChannelActive(channel.channelKey)) return []
          const message = readSignedMessageEntry(entry, channel.channelKey)
          if (message) {
            allMessages.push({
              ...message,
              _coreKey: coreKeyHex,
              _index: i,
            })
          }
        } catch {
          if (!this.#isChannelActive(channel.channelKey)) return []
          break
        }
      }
    }

    if (!this.#isChannelActive(channel.channelKey)) return []

    const messages = sortChannelMessages(
      allMessages,
      limit || CHANNEL_MESSAGE_LIMIT,
      offset || 0
    )
    if (!this.#isChannelActive(channel.channelKey)) return []
    if (!offset) this.#cacheChannelMessages(channel.channelKey, messages)
    if (!this.#isChannelActive(channel.channelKey)) {
      this.#channelMessageCache.delete(channel.channelKey)
      return []
    }
    this.#emitSnapshot()
    return messages
  }

  // Rebuild from locally readable signed blocks. Profiles are not chat
  // messages and must not move the conversation preview or unread cursor.
  async getChannelMemberProfiles({ channelName }) {
    this.#ensureReady()
    const channel = this.#resolveChannel(channelName)
    const cores = this.#channelCores.get(channel.channelKey)
    if (!cores) throw new Error('Channel runtime is not initialized')
    const updates = []
    const now = Date.now()
    for (const [writer, core] of cores) {
      for (let index = 0; index < core.length; index++) {
        const entry = await core.get(index, { wait: false })
        if (!entry) break
        const patch = readSignedProfileEntry(entry, channel.channelKey, now)
        if (patch) updates.push({ patch, writer, index })
      }
    }
    const members = new Map()
    updates.sort(
      (a, b) =>
        a.patch.profileUpdatedAt - b.patch.profileUpdatedAt ||
        (a.writer < b.writer ? -1 : a.writer > b.writer ? 1 : a.index - b.index)
    )
    for (const { patch } of updates) {
      const previous = members.get(patch.address)
      if (previous?.profileUpdatedAt === patch.profileUpdatedAt) continue
      const member = { ...previous, ...patch }
      if (member.tag === null) delete member.tag
      members.set(member.address, member)
    }
    return [...members.values()]
  }

  updateChannelMemberProfile(input) {
    return this.#enqueueChannelWrite(input, 'profile')
  }

  sendChannelMessage(input = {}) {
    return this.#enqueueChannelWrite(input, 'message')
  }

  async #enqueueChannelWrite(input, kind) {
    this.#ensureReady()
    const channel = this.#resolveChannel(input.channelName || input.name)
    const key = channel.channelKey
    const store = this.#store
    const previous = this.#channelMessageQueues.get(key) || Promise.resolve()
    const pending = previous
      .catch(() => {})
      .then(() => {
        if (this.#store !== store) throw new Error('P2P core is not ready')
        return this.#writeChannelEntry(input, kind)
      })
    const completed = pending.then(
      () => {},
      () => {}
    )
    this.#channelMessageQueues.set(key, completed)
    try {
      return await pending
    } finally {
      if (this.#channelMessageQueues.get(key) === completed)
        this.#channelMessageQueues.delete(key)
    }
  }

  async #writeChannelEntry(input, kind) {
    this.#ensureReady()
    const channelName = input.channelName || input.name
    const channel = this.#resolveChannel(channelName)
    const localKeyHex = this.#channelLocalCoreKey.get(channel.channelKey)
    const coresMap = this.#channelCores.get(channel.channelKey)
    const core = localKeyHex && coresMap ? coresMap.get(localKeyHex) : null
    if (!core) {
      throw new Error('Channel runtime is not initialized')
    }

    // The app signs the body with its device key; this core checks it and
    // never edits it (signatures.md §4.6).
    const { signed } = input
    const validate =
      kind === 'profile' ? signedProfileError : signedMessageError
    const error = validate(signed, { channelId: channel.channelKey })
    if (error) throw new Error(`Invalid signed ${kind}: ${error}`)
    const { body } = signed

    const index = await this.#refreshChannelHistoryIndex(channel.channelKey)
    const existing = index.ownEntries.get(`${body.author}:${body.id}`)?.entry
    if (existing) {
      if (canonicalJson(existing.body) !== canonicalJson(body))
        throw new Error('clientMessageId already identifies another message')
      if (kind === 'profile') return
      return readSignedMessageEntry(existing, channel.channelKey)
    }

    const entry = buildSignedEntry(
      signed,
      await this.#getNextChannelMessageTimestamp(channel.channelKey)
    )
    await core.append(entry)
    if (this.#addChannelLocalMember(channel.channelKey, body.author)) {
      this.#broadcastChannelHello()
    }
    if (kind === 'profile') return
    const message = readSignedMessageEntry(entry, channel.channelKey)
    if (!this.#isChannelActive(channel.channelKey)) return message

    channel.lastMessageAt = new Date(message.timestamp).toISOString()
    claimItem(channel, this.#currentAccount())
    this.#saveChannels()
    this.#cacheChannelMessages(channel.channelKey, [
      ...(this.#channelMessageCache.get(channel.channelKey) || []),
      message,
    ])
    this.#broadcastChannelHello()
    return message
  }

  getChannelPresence(input = {}) {
    this.#ensureReady()
    const channel = this.#resolvePresenceChannel(input)
    this.#pruneStaleChannelPresence()
    return this.#getChannelPresenceList(channel.channelKey)
  }

  #applyPresence(channel, body, session) {
    switch (body.status) {
      case 'online':
        return this.#upsertChannelPresenceSession(channel, session)
      case 'heartbeat':
        return this.#touchChannelPresenceSession(channel, session)
      case 'profile':
        return this.#updateChannelPresenceProfile(channel, session)
      case 'offline':
        return this.#removeChannelPresenceSessions(
          channel.channelKey,
          session
        ).at(-1)
    }
  }

  #acceptLocalPresence(input, status) {
    this.#ensureReady()
    const channel = this.#resolvePresenceChannel(input)
    const error = signedPresenceError(input.signed, {
      channelId: channel.channelKey,
      status,
    })
    if (error) throw new Error(error)
    const frame = createSignedPresenceFrame(
      JSON.parse(JSON.stringify(input.signed))
    )
    this.#applyPresence(channel, frame.body, {
      ...presenceSession(frame.body, 'local'),
      local: true,
      frame,
    })
    this.#broadcastChannelPresence(frame)
    this.#emitSnapshot()
    return this.#getChannelPresenceList(channel.channelKey)
  }

  joinChannelPresence(input = {}) {
    return this.#acceptLocalPresence(input, 'online')
  }

  heartbeatChannelPresence(input = {}) {
    return this.#acceptLocalPresence(input, 'heartbeat')
  }

  leaveChannelPresence(input = {}) {
    return this.#acceptLocalPresence(input, 'offline')
  }

  // Voice signaling (docs/protocol/v2/voice.md). The app signs the frame; this
  // node checks it, broadcasts it one hop, or sends it to the target session.
  sendChannelVoice(input = {}) {
    this.#ensureReady()
    const channel = this.#resolvePresenceChannel(input)
    const frame = voiceFrame(JSON.parse(JSON.stringify(input.signed || {})))
    const error = checkVoiceFrame(verifySignedEnvelope, frame, {
      channelId: channel.channelKey,
    })
    if (error) throw new Error(error)
    return this.#routeVoice(frame, 'local')
  }

  /** The source is 'local' for the app, otherwise the peer's stream. */
  #routeVoice(frame, source) {
    const route = this.#voiceRoutes.accept(frame, source)
    if (!route) return false
    if (route.broadcast) {
      if (source === 'local') {
        for (const stream of [...this.#channelStreams.keys()]) {
          this.#sendChannelFrame(stream, frame)
        }
      } else this.#send('channel.voice', { event: voiceEvent(frame) })
    } else if (route.target === 'local') {
      this.#send('channel.voice', { event: voiceEvent(frame) })
    } else if (source === 'local') {
      this.#sendChannelFrame(route.target, frame)
    }
    return true
  }

  #processChannelVoiceMessage(stream, msg) {
    const channelId = msg.body?.channelId
    if (!channelId || !this.#isChannelAllowedForStream(stream, channelId))
      return
    if (!checkVoiceFrame(verifySignedEnvelope, msg, { channelId }))
      this.#routeVoice(msg, stream)
  }

  async publishFile(input = {}, requestId = createId('publish')) {
    this.#ensureReady()
    const fileName = sanitizeLibraryName(input.name || input.fileName)
    const transfer = this.#upsertTransfer({
      id: requestId,
      kind: 'publish',
      status: 'running',
      fileName,
      progress: 5,
      message: 'Calculating UnixFS CID',
    })

    try {
      const source = this.#createFileSource(input)
      const result = await calculateCid(source, (loaded, total) => {
        this.#patchTransfer(requestId, {
          progress: total > 0 ? 5 + Math.round((loaded / total) * 20) : 25,
          message: 'Calculating UnixFS CID',
        })
      })
      const cid = result.cid
      const size = result.size || Number(input.size) || 0
      const { driveName } = this.#getCidInfo(cid)
      const driveKey = `/${cid}`
      const drive = await this.#getOrCreateDrive(driveName)

      this.#upsertTransfer({
        ...transfer,
        cid,
        link: buildMostLink(cid, fileName),
        progress: 30,
        message: 'Writing file into Hyperdrive',
      })

      if (!(await this.#hasLocalCidContent(drive, driveKey))) {
        if (source.buffer) {
          await writeBufferToDrive(drive, driveKey, source.buffer)
        } else {
          await pipeFileToDrive(source.filePath, drive, driveKey)
        }
      }

      await this.#joinCidTopic(cid)
      const holding = this.#upsertHolding({
        cid,
        fileName,
        size,
        driveName,
        localPath: source.filePath,
        source: 'published',
      })

      const completed = this.#upsertTransfer({
        ...transfer,
        cid,
        link: buildMostLink(cid, fileName),
        status: 'completed',
        progress: 100,
        message: 'Published and seeding',
      })

      this.#log('info', `Published ${fileName} as ${cid.slice(0, 16)}`)
      return {
        transfer: completed,
        holding: this.#toMobileHolding(holding),
      }
    } catch (err) {
      const failed = this.#upsertTransfer({
        ...transfer,
        status: 'failed',
        progress: 0,
        message: err instanceof Error ? err.message : 'Publish failed',
      })
      this.#log('error', failed.message)
      throw err
    }
  }

  /**
   * Publishes the list of a folder's files under its own CID
   * (docs/protocol/v2/file-transfer.md §5.2). The files are seeded already.
   */
  async shareFolder(input = {}) {
    this.#ensureReady()
    const folder = planFolderShare(this.#libraryFiles(), input.path)
    const sources = []
    for (const file of folder.files) {
      const drive = await this.#getOrCreateDrive(
        this.#getCidInfo(file.cid).driveName
      )
      const driveKey = `/${file.cid}`
      if (!(await this.#hasLocalCidContent(drive, driveKey))) {
        const error = new Error(`File is not on this device: ${file.path}`)
        error.code = 'FOLDER_FILES_MISSING'
        throw error
      }
      sources.push({
        path: file.path,
        content: (async function* () {
          yield* drive.createReadStream(driveKey, { wait: false })
        })(),
      })
    }
    const directory = await buildDirectory(sources, importer)
    const cid = directory.cid.toString()

    // The same content shared under another name has the same CID and moves to
    // the new name; a folder another device published as a file of its own
    // would vanish from the library.
    const known = this.#libraryFiles().find(file => file.cid === cid)
    if (known && !known.folderShare) {
      const error = new Error('This folder is in the file library already')
      error.code = 'FOLDER_ALREADY_LISTED'
      throw error
    }

    const { driveName } = this.#getCidInfo(cid)
    const drive = await this.#getOrCreateDrive(driveName)
    // The root last: once it is readable, the whole list is.
    for (const blockCid of [
      ...[...directory.blocks.keys()].filter(key => key !== cid),
      cid,
    ]) {
      const driveKey = blockCid === cid ? `/${cid}` : `/.unixfs/${blockCid}`
      if (await this.#hasLocalCidContent(drive, driveKey)) continue
      await writeBufferToDrive(drive, driveKey, directory.blocks.get(blockCid))
    }
    await this.#joinCidTopic(cid)
    this.#upsertHolding({
      cid,
      fileName: folder.path,
      kind: 'collection',
      fileCount: directory.files.length,
      size: directory.totalSize,
      driveName,
      source: 'published',
    })
    // One link per folder, as on the desktop: an older list is replaced.
    for (const file of this.#libraryFiles()) {
      if (!file.folderShare || file.cid === cid) continue
      if (file.fileName === folder.path) {
        await this.deleteHolding({ cid: file.cid })
      }
    }
    this.#log('info', `Shared folder ${folder.path} as ${cid.slice(0, 16)}`)
    return { cid, fileName: folder.path, link: buildMostLink(cid, folder.path) }
  }

  async downloadLink(input = {}, requestId = createId('download')) {
    this.#ensureReady()
    if (Array.isArray(input.selectedFiles) && input.selectedFiles.length > 0) {
      return this.#downloadFolder(input, requestId)
    }
    return this.#downloadFile(input, requestId, transfer =>
      this.#upsertTransfer(transfer)
    )
  }

  /**
   * The files of a folder link as { path, cid, size, localAvailable }, or
   * null when the link is a single file.
   */
  async inspectLink(input = {}) {
    this.#ensureReady()
    const { cid } = splitMostLink(input.link)
    if (!isDagPbCid(cid)) return { files: null }
    let inspection = this.#folderInspections.get(cid)
    if (!inspection) {
      inspection = this.#readFolder(
        cid,
        input.timeout || DOWNLOAD_DISCOVERY_TIMEOUT
      ).finally(() => this.#folderInspections.delete(cid))
      this.#folderInspections.set(cid, inspection)
    }
    const files = await inspection
    return {
      files:
        files &&
        files.map(file => ({ ...file, localAvailable: this.#holds(file.cid) })),
    }
  }

  async #readFolder(cid, timeout) {
    const requestId = createId('inspect')
    const deadline = Date.now() + timeout
    const triedKeys = new Set()
    const held = this.#visibleHoldings().find(holding => holding.cid === cid)
    if (held?.kind !== 'collection' && this.#holds(cid)) return null
    await this.#joinCidTopic(cid)
    try {
      for (;;) {
        const source = await this.#waitForRemoteCidDrive(
          cid,
          deadline - Date.now(),
          requestId,
          triedKeys
        )
        if (!source) throw noSeedError()
        try {
          const rootSize = Number(source.entry.value?.blob?.byteLength) || 0
          // A folder's drive holds the directory block, a large file's drive
          // the file itself, which never fits in one block.
          if (rootSize > MAX_DIRECTORY_BLOCK_BYTES) return null
          const blocks = new Map()
          return await listFolderFiles(cid, async blockCid => {
            if (!blocks.has(blockCid)) {
              blocks.set(
                blockCid,
                await this.#readDirectoryBlock(
                  source.drive,
                  blockCid === cid ? `/${cid}` : `/.unixfs/${blockCid}`,
                  blockCid,
                  requestId
                )
              )
            }
            return blocks.get(blockCid)
          })
        } catch (err) {
          if (err.code === 'FOLDER_TOO_LARGE') throw err
          // Bytes that are not the root block, but too many for one chunk of
          // a file: a file just above the chunk size.
          if (
            err.code === 'NOT_A_BLOCK' &&
            err.cid === cid &&
            err.size > FILE_CHUNK_BYTES
          ) {
            return null
          }
          this.#log(
            'warn',
            `Seed drive ${source.keyHex.slice(0, 16)} has no usable folder list for ${cid.slice(0, 16)}: ${err.message}`
          )
        } finally {
          if (!source.local) await source.drive.close().catch(() => {})
        }
      }
    } finally {
      if (
        !this.#activeDownloadCids.has(cid) &&
        !this.#holdings.some(holding => holding.cid === cid)
      ) {
        await this.#leaveCidTopic(cid)
      }
    }
  }

  async #readDirectoryBlock(drive, driveKey, cid, requestId) {
    const entry = await this.#waitForDriveEntry(
      drive,
      driveKey,
      STREAM_READ_TIMEOUT,
      requestId
    )
    const size = Number(entry?.value?.blob?.byteLength) || 0
    if (!size) throw new Error(`Directory block not found: ${cid}`)
    if (size > MAX_DIRECTORY_BLOCK_BYTES) {
      throw new Error(`Directory block is too large: ${cid}`)
    }
    let timer = null
    const block = await Promise.race([
      drive.get(driveKey),
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`Directory block timed out: ${cid}`)),
          STREAM_READ_TIMEOUT
        )
      }),
    ]).finally(() => clearTimeout(timer))
    if (!block || !(await matchesDagPbCid(cid, block))) {
      const error = new Error(`Directory block CID mismatch: ${cid}`)
      error.code = 'NOT_A_BLOCK'
      error.cid = cid
      error.size = size
      throw error
    }
    return block
  }

  // Downloads the chosen files of a folder one by one, each by its own CID
  // and with its own check, under one transfer. Files without a usable seed
  // are listed in unavailablePaths; the others are kept.
  async #downloadFolder(input, requestId) {
    const { cid, fileName } = splitMostLink(input.link)
    const selectedFiles = input.selectedFiles.map(file => ({
      path: String(file.path || ''),
      cid: getCidInfo(file.cid).cid,
    }))
    if (this.#activeDownloadCids.has(cid)) {
      throw new Error('A download for this CID is already running')
    }

    this.#cancelledDownloads.delete(requestId)
    const total = selectedFiles.length
    const transfer = this.#upsertTransfer({
      id: requestId,
      kind: 'download',
      status: 'running',
      fileName,
      cid,
      link: buildMostLink(cid, fileName),
      selectedFiles,
      progress: 0,
      message: 'Downloading file',
    })
    const unavailablePaths = []

    this.#activeDownloadCids.add(cid)
    try {
      for (const [index, file] of selectedFiles.entries()) {
        this.#assertDownloadActive(requestId)
        const childId = `${requestId}_${index}`
        this.#folderChildIds.set(requestId, childId)
        let shown = -1
        try {
          await this.#downloadFile(
            {
              link: buildMostLink(file.cid, `${fileName}/${file.path}`),
              timeout: input.timeout,
            },
            childId,
            child => {
              const progress = Math.floor(
                ((index + child.progress / 100) / total) * 100
              )
              if (child.status === 'running' && progress > shown) {
                shown = progress
                this.#patchTransfer(requestId, { progress })
              }
              return child
            }
          )
        } catch (err) {
          this.#assertDownloadActive(requestId)
          if (!NO_USABLE_SEED_CODES.has(err.code)) throw err
          unavailablePaths.push(file.path)
        }
      }
      this.#assertDownloadActive(requestId)
      if (unavailablePaths.length === total) throw noSeedError()

      const completed = this.#upsertTransfer({
        ...transfer,
        status: 'completed',
        progress: 100,
        ...(unavailablePaths.length > 0 ? { unavailablePaths } : {}),
        message:
          unavailablePaths.length > 0
            ? 'Downloaded without files that have no online seed'
            : 'Downloaded and seeding',
      })
      return { transfer: completed, holding: null }
    } catch (err) {
      const failed = this.#upsertTransfer({
        ...transfer,
        status: 'failed',
        progress: 0,
        message: err instanceof Error ? err.message : 'Download failed',
      })
      this.#log('error', failed.message)
      throw err
    } finally {
      this.#folderChildIds.delete(requestId)
      this.#cancelledDownloads.delete(requestId)
      this.#activeDownloadCids.delete(cid)
    }
  }

  // `record` stores the state of the transfer; a file of a folder reports to
  // the folder's transfer instead of having its own.
  async #downloadFile(input, requestId, record) {
    const parsed = splitMostLink(input.link)
    const cid = parsed.cid
    const fileName = storeReceivedFileName(
      sanitizeLibraryName(parsed.fileName),
      this.#distribution
    )
    const { driveName } = this.#getCidInfo(cid)
    const driveKey = `/${cid}`
    const tempPath = path.join(this.#downloadPath, `${cid}.part`)
    if (this.#getKeepAllSkipped().delete(cid)) this.#saveKeepAllSkipped()

    if (this.#activeDownloadCids.has(cid)) {
      throw new Error('A download for this CID is already running')
    }

    this.#cancelledDownloads.delete(requestId)
    const transfer = record({
      id: requestId,
      kind: 'download',
      status: 'running',
      fileName,
      cid,
      link: buildMostLink(cid, fileName),
      background: input.background === true || undefined,
      progress: 5,
      message: 'Connecting to CID topic',
    })

    this.#activeDownloadCids.add(cid)
    try {
      const drive = await this.#getOrCreateDrive(driveName)
      const existingHolding = this.#holdings.find(
        holding => holding.cid === cid
      )
      if (
        existingHolding &&
        (await this.#hasLocalCidContent(drive, driveKey))
      ) {
        await this.#joinCidTopic(cid)
        this.#claimHolding(existingHolding, { fileName, source: 'downloaded' })
        const completed = record({
          ...transfer,
          status: 'completed',
          progress: 100,
          message: 'Already available in local holdings',
        })
        this.#log('info', `CID already exists locally ${cid.slice(0, 16)}`)
        return {
          transfer: completed,
          holding: this.#toMobileHolding(existingHolding),
          alreadyExists: true,
        }
      }

      await this.#joinCidTopic(cid)

      record({
        ...transfer,
        progress: 10,
        message: 'Finding peers',
      })

      const discoveryDeadline =
        Date.now() + (input.timeout || DOWNLOAD_DISCOVERY_TIMEOUT)
      const triedKeys = new Set()
      // Stalls per drive key; see the SOURCE_STALLED branch below.
      const stalledKeys = new Map()
      let sourceMismatch = null
      let totalBytes = 0
      let downloaded = null
      // Set when a seed used up its stall retries: look for another seed
      // for one more stall timeout only, then fail with the stall instead
      // of waiting out the whole discovery deadline.
      let stallRetriesSpent = false
      for (;;) {
        const remaining = discoveryDeadline - Date.now()
        const source = await this.#waitForRemoteCidDrive(
          cid,
          stallRetriesSpent
            ? Math.min(remaining, STREAM_READ_TIMEOUT)
            : remaining,
          requestId,
          triedKeys,
          stalledKeys
        )
        stallRetriesSpent = false
        if (!source) {
          throw sourceMismatch || noSeedError()
        }
        try {
          const entry = source.entry
          totalBytes = Number(entry?.value?.blob?.byteLength) || 0
          if (totalBytes > this.#maxFileSizeBytes) {
            const tooLarge = new Error(
              'Downloaded file exceeds the configured maximum file size'
            )
            tooLarge.code = 'FILE_SIZE_ERROR'
            throw tooLarge
          }
          let resumeBytes = fileExists(tempPath)
            ? fs.statSync(tempPath).size
            : 0
          if (resumeBytes > totalBytes) {
            safeRm(tempPath)
            resumeBytes = 0
          }

          record({
            ...transfer,
            progress: 20,
            phase: 'downloading',
            totalBytes,
            completedBytes: resumeBytes,
            message: resumeBytes
              ? 'Resuming downloaded bytes'
              : 'Downloading file',
          })

          const readStream = source.drive.createReadStream(driveKey, {
            start: resumeBytes,
          })
          let loaded = 0
          const transferError = await pipeDriveToFile(readStream, tempPath, {
            timeout: STREAM_READ_TIMEOUT,
            append: resumeBytes > 0,
            onProgress: nextLoaded => {
              this.#assertDownloadActive(requestId)
              loaded = resumeBytes + nextLoaded
              if (totalBytes > 0) {
                const progress = 20 + Math.round((loaded / totalBytes) * 60)
                record({
                  ...transfer,
                  progress: Math.min(progress, 80),
                  completedBytes: loaded,
                  message: 'Downloading file',
                })
              }
            },
          }).then(
            () => null,
            err => err
          )
          // A seed that stops sending may only have lost its connection for a
          // moment: other seeds go first, then it is tried again a bounded
          // number of times. The bytes received so far stay in the resume
          // cache, and each attempt stops at the declared size.
          if (transferError?.code === 'SOURCE_STALLED') {
            sourceMismatch = transferError
            const stalls = (stalledKeys.get(source.keyHex) || 0) + 1
            stalledKeys.set(source.keyHex, stalls)
            if (!source.local && stalls <= SOURCE_STALL_RETRIES) {
              triedKeys.delete(source.keyHex)
            } else {
              stallRetriesSpent = true
            }
            this.#log(
              'warn',
              `Seed drive ${source.keyHex.slice(0, 16)} stalled for ${cid.slice(0, 16)} (${stalls}); trying another seed`
            )
            continue
          }
          if (transferError) throw transferError

          this.#assertDownloadActive(requestId)

          record({
            ...transfer,
            progress: 85,
            phase: 'verifying',
            completedBytes: totalBytes,
            message: 'Verifying CID',
          })

          downloaded = await calculateCid(
            { filePath: tempPath },
            (loaded, total) => {
              this.#assertDownloadActive(requestId)
              this.#patchTransfer(requestId, {
                progress:
                  total > 0 ? 85 + Math.round((loaded / total) * 10) : 95,
                message: 'Verifying CID',
              })
            }
          )
          if (!source.local) {
            const error = await freeDriveEntry(
              source.drive,
              driveKey,
              storedBytesExcept(this.#holdings, cid)
            )
            if (error) {
              this.#log(
                'warn',
                `Failed to free the seed's copy of ${cid.slice(0, 16)}: ${error.message}`
              )
            }
          }
          this.#assertDownloadActive(requestId)
          if (downloaded.cid !== cid) {
            safeRm(tempPath)
            sourceMismatch = new Error(
              `File content CID mismatch. Expected ${cid}, got ${downloaded.cid}.`
            )
            sourceMismatch.code = 'CID_MISMATCH'
            this.#log(
              'warn',
              `Seed drive ${source.keyHex.slice(0, 16)} served wrong content for ${cid.slice(0, 16)}`
            )
            // Resumed bytes came from an earlier attempt, so the mismatch
            // may be the cache's; retry this source from byte 0.
            if (resumeBytes > 0) triedKeys.delete(source.keyHex)
            continue
          }
          break
        } finally {
          if (!source.local) await source.drive.close().catch(() => {})
        }
      }

      this.#assertDownloadActive(requestId)
      const savedSize = downloaded.size || totalBytes || 0
      if (!(await this.#hasLocalCidContent(drive, driveKey))) {
        await pipeFileToDrive(tempPath, drive, driveKey)
        if (!(await this.#hasLocalCidContent(drive, driveKey))) {
          throw new Error('The downloaded file could not be stored')
        }
      }

      await this.#joinCidTopic(cid)
      const holding = this.#upsertHolding({
        cid,
        fileName,
        size: savedSize,
        driveName,
        localPath: '',
        source: 'downloaded',
      })
      // The drive holds the only copy; exportHolding makes a file on demand.
      // Until the holding is recorded the cache lets a retry finish at once.
      safeRm(tempPath)

      const completed = record({
        ...transfer,
        status: 'completed',
        progress: 100,
        message: 'Downloaded and seeding',
        phase: 'completed',
        completedBytes: savedSize,
        totalBytes: savedSize,
      })

      this.#log('info', `Downloaded and seeding ${cid.slice(0, 16)}`)
      return {
        transfer: completed,
        holding: this.#toMobileHolding(holding),
      }
    } catch (err) {
      if (tempPath && this.#cancelledDownloads.has(requestId)) safeRm(tempPath)
      const drive = this.#drives.get(driveName)
      if (!drive || !(await this.#hasLocalCidContent(drive, driveKey))) {
        await this.#leaveCidTopic(cid)
        if (this.#holdings.some(holding => holding.cid === cid)) {
          this.#setSeedState(cid, {
            status: 'error',
            localAvailable: false,
            error: 'Local CID content is missing; publish or download it again',
          })
        }
      }
      const failed = record({
        ...transfer,
        status: 'failed',
        progress: 0,
        message: err instanceof Error ? err.message : 'Download failed',
      })
      this.#log('error', failed.message)
      throw err
    } finally {
      this.#cancelledDownloads.delete(requestId)
      this.#activeDownloadCids.delete(cid)
    }
  }

  async cancelDownload(input = {}) {
    this.#ensureReady()
    const { cid } = getCidInfo(input.cid)
    const transfers = this.#transfers.filter(
      transfer =>
        transfer.kind === 'download' &&
        transfer.cid === cid &&
        transfer.status === 'running'
    )

    for (const transfer of transfers) {
      this.#cancelledDownloads.add(transfer.id)
      const childId = this.#folderChildIds.get(transfer.id)
      if (childId) this.#cancelledDownloads.add(childId)
      this.#patchTransfer(transfer.id, {
        status: 'failed',
        progress: 0,
        message: 'Download cancelled',
      })
    }

    if (transfers.length > 0) await this.#leaveCidTopic(cid)
    return { cid, snapshot: this.getSnapshot() }
  }

  async deleteHolding(input = {}) {
    this.#ensureReady()
    const { cid, driveName } = this.#getCidInfo(input.cid)
    const account = this.#currentAccount()
    const existing = this.#visibleHoldings().find(
      holding => holding.cid === cid
    )
    if (!existing) {
      // A file only in the account's list (another device has it): remove
      // the record from the list on every device, as desktop deletion does.
      // Files other devices hold stay where they are.
      const addresses = (this.#accountSync?.addresses() || []).filter(address =>
        this.#accountSync
          .list(address, { kind: 'file' })
          .some(entry => entry.id === cid)
      )
      if (addresses.length === 0) {
        throw new Error('This CID is not available in local holdings')
      }
      // A download of it (keep-all or quick send) would record a holding
      // and publish the record again: stop it first.
      if (this.#activeDownloadCids.has(cid)) await this.cancelDownload({ cid })
      for (const address of addresses) {
        await this.#accountSync.append(address, {
          kind: 'file',
          id: cid,
          deleted: true,
        })
      }
      if (this.#getKeepAllSkipped().delete(cid)) this.#saveKeepAllSkipped()
      this.#log('info', `Removed account file record ${cid.slice(0, 16)}`)
      this.#emitSnapshot()
      return { cid, snapshot: this.getSnapshot() }
    }

    // A shared folder is only its list of files, and the library has no use
    // for one that no longer opens: its record goes too, as on the desktop.
    if (existing.kind === 'collection' && this.#accountFile(account, cid)) {
      await this.#accountSync.append(account, {
        kind: 'file',
        id: cid,
        deleted: true,
      })
    }

    if (releaseItem(existing, account)) {
      // Another account on this phone still has the file: keep its content.
      this.#saveHoldings()
      this.#skipKeepAll(cid)
      this.#emitSnapshot()
      return { cid, snapshot: this.getSnapshot() }
    }

    await this.#leaveCidTopic(cid)
    await this.#clearLocalCidContent(cid, driveName)

    for (const cleanupPath of getInternalHoldingCleanupPaths(
      {
        localPath: existing.localPath,
        downloadPath: this.#downloadPath,
      },
      path
    )) {
      if (fileExists(cleanupPath)) safeRm(cleanupPath)
    }
    const exported = this.#exports.get(cid)
    if (exported) safeRm(exported.path)
    this.#exports.delete(cid)

    this.#removeHolding(cid)
    this.#skipKeepAll(cid)
    this.#log('info', `Deleted local holding ${cid.slice(0, 16)}`)

    return {
      cid,
      snapshot: this.getSnapshot(),
    }
  }

  // The file library works as on the desktop node: a folder is a path in the
  // file names, so moving and renaming change the list, never the content.
  #libraryFiles() {
    const account = this.#currentAccount()
    return [
      ...this.#visibleHoldings().map(item => this.#holdingView(item, account)),
      ...this.#syncedFiles(account),
    ]
  }

  async #updateLibraryFiles(updates) {
    const account = this.#currentAccount()
    for (const { cid, ...settings } of updates) {
      const holding = this.#visibleHoldings().find(item => item.cid === cid)
      if (holding) {
        Object.assign(claimItem(holding, account), settings)
        continue
      }
      // Only another device has it: change the account's record.
      await this.#accountSync.append(account, {
        kind: 'file',
        id: cid,
        data: { ...this.#accountFile(account, cid), ...settings },
      })
    }
    this.#saveHoldings()
    this.#emitSnapshot()
    return { snapshot: this.getSnapshot() }
  }

  /** The store's rule for names of received files holds for new names too. */
  #storeMovedName({ cid, fileName }) {
    const holding = this.#visibleHoldings().find(item => item.cid === cid)
    const received =
      holding && this.#holdingView(holding).source === 'downloaded'
    return {
      cid,
      fileName: received
        ? storeReceivedFileName(fileName, this.#distribution)
        : fileName,
    }
  }

  /** Moves or renames files: `{ files: [{ cid, fileName }] }`. */
  async moveFiles(input = {}) {
    this.#ensureReady()
    const moves = (input.files || []).map(move => this.#storeMovedName(move))
    return this.#updateLibraryFiles(planFileMoves(this.#libraryFiles(), moves))
  }

  async renameFolder(input = {}) {
    this.#ensureReady()
    return this.#updateLibraryFiles(
      planFolderRename(this.#libraryFiles(), input.oldPath, input.newPath)
    )
  }

  async setStarred(input = {}) {
    this.#ensureReady()
    const known = new Set(this.#libraryFiles().map(file => file.cid))
    const cids = [...new Set(input.cids || [])]
    if (!cids.every(cid => known.has(cid))) throw new Error('File not found')
    const starred = input.starred === true
    return this.#updateLibraryFiles(cids.map(cid => ({ cid, starred })))
  }

  async exportHolding(input = {}) {
    this.#ensureReady()
    const { cid, driveName } = this.#getCidInfo(input.cid)
    const existing = this.#visibleHoldings().find(
      holding => holding.cid === cid
    )
    if (!existing) {
      throw new Error('This CID is not available in local holdings')
    }
    if (existing.kind === 'collection') {
      throw new Error('A shared folder cannot be exported as a file')
    }

    const { fileName: ownName } = this.#holdingView(existing)
    const fileName = sanitizeFilename(
      getPathBaseName(input.fileName || ownName || cid)
    )
    const drive = await this.#getOrCreateDrive(driveName)
    if (!(await this.#hasLocalCidContent(drive, `/${cid}`))) {
      await this.#leaveCidTopic(cid)
      this.#setSeedState(cid, {
        status: 'error',
        localAvailable: false,
        error: 'Local CID content is missing; publish or download it again',
      })
      throw new Error('Local Hyperdrive content is not available for export')
    }

    let running = this.#runningExports.get(cid)
    if (!running) {
      running = this.#exportFile(existing, fileName, drive).finally(() =>
        this.#runningExports.delete(cid)
      )
      this.#runningExports.set(cid, running)
    }
    const { path: filePath, size } = await running

    this.#log('info', `Prepared ${fileName} for export`)
    return {
      filePath,
      fileName,
      size,
      holding: this.#toMobileHolding(existing),
    }
  }

  async #exportFile(holding, fileName, drive) {
    const { cid } = holding
    const { localPath } = holding
    for (const filePath of [this.#exports.get(cid)?.path, localPath]) {
      if (!fileExists(filePath)) continue
      const cached = await calculateCid({ filePath }).catch(() => null)
      if (cached?.cid !== cid) continue
      // A copy saved by an older version is not an export: it stays until
      // #releaseSavedCopies has verified the drive, at the next start.
      if (filePath === localPath) this.#lentCopies.add(filePath)
      else this.#recordExport(cid, filePath, cached.size)
      return { path: filePath, size: cached.size }
    }

    // Named by CID while it is written: two files being exported at the same
    // time may share a file name.
    const tempPath = path.join(this.#downloadPath, `${cid}.export.part`)
    safeRm(tempPath)
    try {
      await pipeDriveToFile(drive.createReadStream(`/${cid}`), tempPath, {
        timeout: STREAM_READ_TIMEOUT,
      })
      const exported = await calculateCid({ filePath: tempPath })
      if (exported.cid !== cid) {
        throw new Error(
          `Exported file CID mismatch. Expected ${cid}, got ${exported.cid}.`
        )
      }
      const exportPath = uniqueSavePath(this.#downloadPath, fileName)
      fs.renameSync(tempPath, exportPath)
      this.#recordExport(cid, exportPath, exported.size)
      return { path: exportPath, size: exported.size }
    } catch (err) {
      safeRm(tempPath)
      throw err
    }
  }

  #recordExport(cid, filePath, size) {
    const usedAt = Date.now()
    this.#exports.set(cid, { path: filePath, size, usedAt })
    for (const oldCid of getExpiredExports(this.#exports, usedAt)) {
      safeRm(this.#exports.get(oldCid).path)
      this.#exports.delete(oldCid)
    }
  }

  // Older versions kept every downloaded file twice: in the downloads folder
  // and in the drive. Drop the first once the second is read back in full and
  // gives the right CID; otherwise leave it, it may be the only good copy.
  async #releaseSavedCopies(swarm) {
    for (const { cid, driveName, localPath } of [...this.#holdings]) {
      if (this.#swarm !== swarm) return
      if (
        !isPathInsideDirectory(localPath, this.#downloadPath, path) ||
        !fileExists(localPath)
      ) {
        continue
      }
      const drive = await this.#getOrCreateDrive(driveName)
      if (!(await this.#hasLocalCidContent(drive, `/${cid}`))) continue
      const stored = await calculateCid({
        stream: drive.createReadStream(`/${cid}`),
      }).catch(() => null)
      if (this.#swarm !== swarm) return
      if (stored?.cid !== cid) {
        this.#log(
          'warn',
          `Kept the saved copy of ${cid.slice(0, 16)}: the seeding copy could not be verified`
        )
        continue
      }
      const holding = this.#holdings.find(item => item.cid === cid)
      if (holding?.localPath !== localPath || this.#lentCopies.has(localPath)) {
        continue
      }
      holding.localPath = ''
      this.#saveHoldings()
      safeRm(localPath)
      this.#log('info', `Released the saved copy of ${cid.slice(0, 16)}`)
    }
  }

  async #openChannelRuntime(channel) {
    const existingMap = this.#channelCores.get(channel.channelKey)
    if (
      channel.localWriterCoreKey &&
      existingMap?.has(channel.localWriterCoreKey)
    ) {
      this.#channelLocalCoreKey.set(
        channel.channelKey,
        channel.localWriterCoreKey
      )
      for (const writerCoreKey of channel.writerCoreKeys || []) {
        if (
          writerCoreKey &&
          writerCoreKey !== channel.localWriterCoreKey &&
          !existingMap.has(writerCoreKey)
        ) {
          await this.#openRemoteChannelCore(channel.channelKey, writerCoreKey)
        }
      }
      return
    }

    const ns = this.#store.namespace(`channel-${channel.channelKey}`)
    const generation = Number.isInteger(channel.writerGeneration)
      ? channel.writerGeneration
      : 0
    channel.writerGeneration = generation
    const keyPair = channelWriterKeyPair(
      this.#cidDriveSecret,
      channel.channelKey,
      generation
    )
    // Explicit manifest: the core key is the manifest hash, so pinning its
    // version keeps this node's writer core key stable across library updates.
    const localCore = ns.get({
      keyPair,
      manifest: { version: 1, signers: [{ publicKey: keyPair.publicKey }] },
      valueEncoding: 'json',
    })
    await localCore.ready()
    await this.#loadChannelLocalMembers(channel.channelKey, localCore)

    const localWriterCoreKey = b4a.toString(localCore.key, 'hex')
    channel.localWriterCoreKey = localWriterCoreKey
    channel.writerCoreKeys = uniqueStrings([
      ...(Array.isArray(channel.writerCoreKeys) ? channel.writerCoreKeys : []),
      localWriterCoreKey,
    ])

    if (!this.#channelCores.has(channel.channelKey)) {
      this.#channelCores.set(channel.channelKey, new Map())
    }
    this.#channelCores
      .get(channel.channelKey)
      .set(localWriterCoreKey, localCore)
    this.#channelLocalCoreKey.set(channel.channelKey, localWriterCoreKey)
    if (!this.#channelPeers.has(channel.channelKey)) {
      this.#channelPeers.set(channel.channelKey, new Map())
    }
    this.#setupChannelAppendListener(localCore, channel.channelKey)

    for (const writerCoreKey of channel.writerCoreKeys) {
      if (writerCoreKey && writerCoreKey !== localWriterCoreKey) {
        await this.#openRemoteChannelCore(channel.channelKey, writerCoreKey)
      }
    }
  }

  async #loadChannelLocalMembers(channelKey, core) {
    const members = new Set()
    this.#channelLocalMembers.set(channelKey, members)
    for (let index = 0; index < core.length; index++) {
      const entry = await core.get(index, { wait: false })
      if (!entry) break
      if (!isSignedEntry(entry)) continue
      const verified = verifySignedEnvelope(entry, { channelId: channelKey })
      if (verified.ok) members.add(String(verified.author).toLowerCase())
    }
  }

  /** Returns true when the address is new for this channel. */
  #addChannelLocalMember(channelKey, address) {
    const members = this.#channelLocalMembers.get(channelKey)
    const normalized = String(address || '').toLowerCase()
    if (!members || !normalized || members.has(normalized)) return false
    members.add(normalized)
    return true
  }

  async #mergeChannelWriterCoreKeys(channel, writerCoreKeys = []) {
    const nextKeys = uniqueStrings(writerCoreKeys)
      .filter(key => HEX_64_REGEX.test(key))
      .slice(0, MAX_HELLO_WRITER_CORE_KEYS)
    if (nextKeys.length === 0) return false

    const previous = new Set(channel.writerCoreKeys || [])
    let changed = false
    for (const writerCoreKey of nextKeys) {
      if (!previous.has(writerCoreKey)) {
        previous.add(writerCoreKey)
        changed = true
      }
      if (writerCoreKey !== this.#channelLocalCoreKey.get(channel.channelKey)) {
        await this.#openRemoteChannelCore(channel.channelKey, writerCoreKey)
      }
    }
    if (changed) {
      channel.writerCoreKeys = [...previous]
      this.#saveChannels()
    }
    return changed
  }

  async #joinChannelDiscoveryTopics(channel) {
    if (!this.#channelDiscoveries.has(channel.channelKey)) {
      const discovery = this.#swarm.join(
        channelTopics(b4a.from(channel.secretKey, 'hex')).replication,
        { server: true, client: true }
      )
      this.#channelDiscoveries.set(channel.channelKey, discovery)
      discovery.flushed?.().then(
        () => this.#emitSnapshot(),
        () => {}
      )
    }

    if (!this.#channelChatDiscoveries.has(channel.channelKey)) {
      const discovery = this.#chatSwarm.join(
        channelTopics(b4a.from(channel.secretKey, 'hex')).chat,
        { server: true, client: true }
      )
      this.#channelChatDiscoveries.set(channel.channelKey, discovery)
      discovery.flushed?.().then(
        () => this.#emitSnapshot(),
        () => {}
      )
      this.#scheduleChannelJoinRefresh(channel.channelKey)
    }
  }

  // Messages arrive over a data-swarm connection (store.replicate), not the
  // chat connection, so a chat peer alone does not bring history.
  #channelHasReplicationPeer(channelKey) {
    for (const core of this.#channelCores.get(channelKey)?.values() || []) {
      if (core.peers?.length > 0) return true
    }
    return false
  }

  #refreshChannelDataDiscovery(channelKey) {
    freshLookup(this.#channelDiscoveries.get(channelKey))
  }

  // Re-lookup a newly joined channel a few times, the chat topic while it has
  // no chat connection and the data topic while none of its cores has a
  // replication peer, then stop (docs/protocol/v2/discovery.md §4).
  // The same schedule runs again whenever a connection closes (see
  // #refreshChannelsAfterPeerLoss); one schedule per channel at a time. A
  // channel whose schedule ended without peers is quiet: a closing connection
  // (of any channel or file) does not restart it for
  // CHANNEL_QUIET_REFRESH_INTERVAL.
  #scheduleChannelJoinRefresh(channelKey) {
    if (this.#channelRefreshActive.has(channelKey)) return
    this.#channelRefreshActive.add(channelKey)
    const done = () => this.#channelRefreshActive.delete(channelKey)
    let step = 0
    const next = () => {
      const delay = CHANNEL_JOIN_REFRESH_DELAYS[step++]
      if (delay === undefined) {
        // Still no peers: other connections closing do not start this
        // channel's lookups again for a while.
        this.#channelQuietUntil.set(
          channelKey,
          Date.now() + CHANNEL_QUIET_REFRESH_INTERVAL
        )
        return done()
      }
      const previous = step > 1 ? CHANNEL_JOIN_REFRESH_DELAYS[step - 2] : 0
      const timer = setTimeout(() => {
        this.#channelRefreshTimers.delete(timer)
        const chatDiscovery = this.#channelChatDiscoveries.get(channelKey)
        if (!chatDiscovery) return done()
        const needChat = (this.#channelPeers.get(channelKey)?.size || 0) === 0
        const needData = !this.#channelHasReplicationPeer(channelKey)
        if (!needChat && !needData) {
          this.#channelQuietUntil.delete(channelKey)
          return done()
        }
        if (needData) this.#refreshChannelDataDiscovery(channelKey)
        if (needChat) freshLookup(chatDiscovery)
        next()
      }, delay - previous)
      timer.unref?.()
      this.#channelRefreshTimers.add(timer)
    }
    next()
  }

  // A phone that moves between Wi-Fi and cellular gets a new address. A
  // connection that does not survive it dies only when it times out (~13 s
  // after switching to Wi-Fi on a real phone), and peers redial only after
  // that. Hyperswarm sends a keep-alive on every connection when the network
  // changes; a connection whose sends then hit a retransmission timeout
  // within NETWORK_CHANGE_PROBE_MS is dropped and the channels are looked up
  // again. Received bytes are no signal: right after Wi-Fi comes up, peers'
  // packets still arrive over cellular while ours no longer reach them, and an
  // idle healthy connection hears only a keep-alive every 5 s. Dropping every connection at once made
  // switches to cellular, whose connections mostly survive, slower
  // (2026-12-08).
  #reconnectOnNetworkChange(swarm) {
    swarm.dht?.on?.('network-change', () => {
      if (swarm.destroyed) return
      const rtoCount = conn => conn.rawStream?.rtoCount ?? 0
      const marks = new Map(
        [...swarm.connections].map(conn => [conn, rtoCount(conn)])
      )
      const timer = setTimeout(() => {
        if (swarm.destroyed) return
        let dropped = 0
        for (const [conn, before] of marks) {
          if (conn.destroyed || rtoCount(conn) <= before) continue
          // Redial the same peer at once, alongside the lookup below.
          const key = conn.remotePublicKey
          if (key) conn.once('close', () => this.#redialPeer(swarm, key))
          conn.destroy()
          dropped += 1
        }
        if (dropped === 0) return
        this.#log('info', `Network changed; reconnecting ${dropped} peers`)
        for (const [channelKey, chat] of this.#channelChatDiscoveries) {
          freshLookup(chat)
          this.#refreshChannelDataDiscovery(channelKey)
        }
      }, NETWORK_CHANGE_PROBE_MS)
      timer.unref?.()
    })
  }

  // An explicit peer is dialled until it connects; it stops being explicit
  // once it does (or after REDIAL_WINDOW_MS) and is then handled as usual.
  #redialPeer(swarm, publicKey) {
    if (swarm.destroyed) return
    swarm.joinPeer(publicKey)
    let timer = null
    const release = () => {
      clearTimeout(timer)
      swarm.off('connection', onconnection)
      if (!swarm.destroyed) swarm.leavePeer(publicKey)
    }
    const onconnection = conn => {
      if (b4a.equals(conn.remotePublicKey, publicKey)) release()
    }
    swarm.on('connection', onconnection)
    timer = setTimeout(release, REDIAL_WINDOW_MS)
    timer.unref?.()
  }

  // A channel that loses its last chat or replication connection looks its
  // topics up again. Hyperswarm does not redial a connection the other side
  // opened, and its own re-lookup on a network change runs while the dead
  // connection still counts, so after a phone switched from cellular to Wi-Fi
  // nothing reconnected the file swarm for over 4 minutes (2026-12-07).
  #refreshChannelsAfterPeerLoss() {
    if (!this.#swarm || this.#swarm.destroyed) return
    const now = Date.now()
    for (const channelKey of this.#channelChatDiscoveries.keys()) {
      if ((this.#channelQuietUntil.get(channelKey) || 0) > now) continue
      this.#scheduleChannelJoinRefresh(channelKey)
    }
  }

  #resolveChannel(channelKeyInput, channels = this.#visibleChannels()) {
    const key = normalizeChannelKey(channelKeyInput)
    const resolvedKey = resolveChannelHandle(key)?.channelKey
    const channel = channels.find(
      item =>
        item.channelKey === key ||
        item.channelId === key ||
        item.channelKey === resolvedKey
    )
    if (!channel) throw new Error('Channel does not exist')
    return channel
  }

  #resolvePresenceChannel(input = {}) {
    const channelName =
      typeof input === 'string'
        ? input
        : input.channelName || input.channel || input.name
    // Presence of an account that just signed out still has to be withdrawn.
    return this.#resolveChannel(channelName, this.#channels)
  }

  #isChannelActive(channelKey) {
    return this.#channels.some(channel => channel.channelKey === channelKey)
  }

  // Per channel: how far each core has been read, the timestamps of valid
  // entries and this node's own entries by author and id. Each write reads
  // only what was appended since the last one; scanning the whole history
  // on every send made a phone's sends slower as the channel grew (0.6 s on
  // a new channel, 2.3 s after a few hundred messages, 2026-12-08).
  // Scans run one at a time per channel, so a send never reads an entry
  // twice alongside the background build after start.
  #refreshChannelHistoryIndex(channelKey) {
    let index = this.#channelHistoryIndex.get(channelKey)
    if (!index) {
      index = {
        scanned: new Map(),
        // Ascending, so the largest ts within the future limit is a binary
        // search whatever the clock says at send time.
        timestamps: [],
        ownEntries: new Map(),
        delivery: { key: '', nodes: new Set() },
        refreshing: Promise.resolve(),
      }
      this.#channelHistoryIndex.set(channelKey, index)
    }
    const run = index.refreshing.then(() =>
      this.#scanChannelHistory(channelKey, index)
    )
    index.refreshing = run.catch(() => {})
    return run
  }

  async #scanChannelHistory(channelKey, index) {
    const coresMap = this.#channelCores.get(channelKey)
    if (!coresMap) return index
    const localKeyHex = this.#channelLocalCoreKey.get(channelKey)
    const now = Date.now()
    for (const [coreKeyHex, core] of coresMap) {
      let i = index.scanned.get(coreKeyHex) || 0
      for (; i < core.length; i++) {
        let entry
        try {
          // A missing peer block must not prevent this writer sending
          // offline; it is read again on the next call.
          entry = await core.get(i, { wait: false })
        } catch {
          break
        }
        if (entry === null) break
        if (
          readSignedMessageEntry(entry, channelKey) ||
          readSignedProfileEntry(entry, channelKey, now)
        ) {
          insertSorted(index.timestamps, entry.ts)
        }
        if (coreKeyHex === localKeyHex && isSignedEntry(entry)) {
          index.ownEntries.set(`${entry.body?.author}:${entry.body?.id}`, {
            entry,
            index: i,
          })
        }
      }
      index.scanned.set(coreKeyHex, i)
    }
    return index
  }

  // ts = max(now, largest valid ts + 1), counting only ts no more than
  // SIGNED_TS_FUTURE_LIMIT_MS ahead of now.
  async #getNextChannelMessageTimestamp(channelKey) {
    const { timestamps } = await this.#refreshChannelHistoryIndex(channelKey)
    const now = Date.now()
    const limit = now + SIGNED_TS_FUTURE_LIMIT_MS
    let low = 0
    let high = timestamps.length
    while (low < high) {
      const mid = (low + high) >> 1
      if (timestamps[mid] <= limit) low = mid + 1
      else high = mid
    }
    const largest = low > 0 ? timestamps[low - 1] : 0
    return Math.max(now, largest + 1)
  }

  #setupChannelAppendListener(core, channelKey) {
    let lastCoreLength = core.length
    core.on('append', async () => {
      if (core.length <= lastCoreLength) return
      if (!this.#isChannelActive(channelKey)) {
        lastCoreLength = core.length
        return
      }

      for (let i = lastCoreLength; i < core.length; i++) {
        try {
          const entry = await core.get(i)
          if (!this.#isChannelActive(channelKey)) {
            lastCoreLength = core.length
            return
          }
          const message = readSignedMessageEntry(entry, channelKey)
          if (!message) continue
          const channel = this.#channels.find(c => c.channelKey === channelKey)
          if (!channel) {
            lastCoreLength = core.length
            return
          }
          const entryTime = Number(message.timestamp) || Date.now()
          const currentTime = Date.parse(channel.lastMessageAt || '') || 0
          if (entryTime > currentTime) {
            if (!this.#isChannelActive(channelKey)) {
              lastCoreLength = core.length
              return
            }
            channel.lastMessageAt = new Date(entryTime).toISOString()
            this.#saveChannels()
          }
          if (!this.#isChannelActive(channelKey)) {
            lastCoreLength = core.length
            return
          }
          this.#cacheChannelMessages(channelKey, [
            ...(this.#channelMessageCache.get(channelKey) || []),
            message,
          ])
          if (!this.#isChannelActive(channelKey)) {
            this.#channelMessageCache.delete(channelKey)
            lastCoreLength = core.length
            return
          }
          // Another account's group: no message event, so no notification.
          if (!itemSettings(channel, this.#currentAccount())) continue
          this.#send('channel.message', {
            channel: channelKey,
            channelKey,
            channelId: channel?.channelId || '',
            message,
            snapshot: this.getSnapshot(),
          })
          if (!this.#isChannelActive(channelKey)) {
            lastCoreLength = core.length
            return
          }
          this.#emitSnapshot()
        } catch (err) {
          this.#log('warn', `Failed to read channel message: ${err.message}`)
        }
      }

      lastCoreLength = core.length
    })
  }

  async #openRemoteChannelCore(channelKey, coreKeyHex) {
    // Hellos can arrive back to back; open each remote core only once.
    const openingKey = `${channelKey}:${coreKeyHex}`
    if (this.#channelCoresOpening.has(openingKey)) return
    this.#channelCoresOpening.add(openingKey)
    try {
      await this.#openRemoteChannelCoreOnce(channelKey, coreKeyHex)
    } finally {
      this.#channelCoresOpening.delete(openingKey)
    }
  }

  async #openRemoteChannelCoreOnce(channelKey, coreKeyHex) {
    const coresMap = this.#channelCores.get(channelKey)
    if (!coresMap || !coreKeyHex || coresMap.has(coreKeyHex)) return

    try {
      const ns = this.#store.namespace(`channel-${channelKey}`)
      const core = ns.get({
        key: b4a.from(coreKeyHex, 'hex'),
        valueEncoding: 'json',
      })
      await core.ready()
      // Fetch every block, now and as the writer appends; history reads
      // only use local blocks and do not request missing ones.
      core.download({ start: 0, end: -1 })
      const normalizedCoreKey = b4a.toString(core.key, 'hex')
      coresMap.set(normalizedCoreKey, core)
      // Learned from a chat hello: look the data topic up now, or its blocks
      // wait for the next scheduled (or ten-minute) lookup.
      if (!this.#channelHasReplicationPeer(channelKey)) {
        this.#refreshChannelDataDiscovery(channelKey)
      }
      this.#setupChannelAppendListener(core, channelKey)
      const channel = this.#channels.find(c => c.channelKey === channelKey)
      if (channel && !channel.writerCoreKeys?.includes(normalizedCoreKey)) {
        channel.writerCoreKeys = uniqueStrings([
          ...(channel.writerCoreKeys || []),
          normalizedCoreKey,
        ])
        this.#saveChannels()
      }
    } catch (err) {
      this.#log('warn', `Failed to open remote channel core: ${err.message}`)
    }
  }

  #addChannelTopicMapping(topicMap, topic, channelIdInput) {
    const channelId = normalizeChannelId(channelIdInput)
    const [topicHex] = normalizeChannelScopeTopics([b4a.toString(topic, 'hex')])
    if (!channelId || !topicHex) return
    const channelIds = topicMap.get(topicHex) || new Set()
    channelIds.add(channelId)
    topicMap.set(topicHex, channelIds)
  }

  #getChannelTopicMap() {
    const topicMap = new Map()
    for (const [channelKey] of this.#channelChatDiscoveries) {
      const channel = this.#channels.find(
        item => item.channelKey === channelKey
      )
      if (!channel) continue
      this.#addChannelTopicMapping(
        topicMap,
        channelTopics(b4a.from(channel.secretKey, 'hex')).chat,
        channel.channelKey
      )
    }
    return topicMap
  }

  #getVerifiedChannelTopics(stream) {
    const record = this.#channelStreams.get(stream)
    const topicMap = this.#getChannelTopicMap()
    let topics = []
    try {
      topics = Array.isArray(record?.info?.topics) ? record.info.topics : []
    } catch {}
    return normalizeChannelScopeTopics(
      topics.map(topic =>
        typeof topic === 'string' ? topic : b4a.toString(topic, 'hex')
      )
    ).filter(topicHex => topicMap.has(topicHex))
  }

  #getAuthorizedChannelIds(stream) {
    const record = this.#channelStreams.get(stream)
    const topicMap = this.#getChannelTopicMap()
    const channelIds = new Set()
    for (const topicHex of record?.authorizedTopics || []) {
      for (const channelId of topicMap.get(topicHex) || []) {
        channelIds.add(channelId)
      }
    }
    return channelIds
  }

  #getChannelProofPublicKeys(stream) {
    const record = this.#channelStreams.get(stream)
    return {
      localPublicKey: this.#chatSwarm?.keyPair?.publicKey,
      remotePublicKey: stream?.remotePublicKey || record?.info?.publicKey,
    }
  }

  #sendChannelProofChallenge(stream) {
    const record = this.#channelStreams.get(stream)
    if (!record) return false
    if (record.localChallenge) return true
    if (!stream || stream.destroyed || stream.writableEnded) {
      this.#removeChannelStream(stream)
      return false
    }

    try {
      record.localChallenge = createChannelProofChallenge()
      stream.write(
        b4a.from(
          `${JSON.stringify({
            v: 2,
            type: 'channel-challenge',
            challenge: record.localChallenge,
          })}\n`
        )
      )
      return true
    } catch {
      this.#removeChannelStream(stream)
      return false
    }
  }

  #sendAvailableChannelProofs(stream) {
    const record = this.#channelStreams.get(stream)
    if (!record?.remoteChallenge) return true
    if (!stream || stream.destroyed || stream.writableEnded) {
      this.#removeChannelStream(stream)
      return false
    }

    const topicMap = this.#getChannelTopicMap()
    const topics = new Set([
      ...this.#getVerifiedChannelTopics(stream),
      ...record.remoteClaimedTopics,
    ])
    const { localPublicKey, remotePublicKey } =
      this.#getChannelProofPublicKeys(stream)
    const proofs = []
    for (const topic of topics) {
      if (record.proofSentTopics.has(topic)) continue
      const channelKey = topicMap.get(topic)?.values().next().value
      const key = channelKey ? this.#channelSecretKey(channelKey) : null
      if (!key) continue
      const proofBytes = createChannelProof({
        key,
        topic,
        challenge: record.remoteChallenge,
        proverPublicKey: localPublicKey,
        verifierPublicKey: remotePublicKey,
      })
      if (!proofBytes) continue
      const proof = b4a.toString(proofBytes, 'hex')
      record.proofSentTopics.add(topic)
      proofs.push({ topic, proof })
    }

    try {
      for (
        let index = 0;
        index < proofs.length;
        index += MAX_CHANNEL_SCOPE_TOPICS_PER_FRAME
      ) {
        stream.write(
          b4a.from(
            `${JSON.stringify({
              v: 2,
              type: 'channel-proof',
              challenge: record.remoteChallenge,
              proofs: proofs.slice(
                index,
                index + MAX_CHANNEL_SCOPE_TOPICS_PER_FRAME
              ),
            })}\n`
          )
        )
      }
      return true
    } catch {
      this.#removeChannelStream(stream)
      return false
    }
  }

  #channelSecretKey(channelKey) {
    const channel = this.#channels.find(item => item.channelKey === channelKey)
    return channel?.secretKey ? b4a.from(channel.secretKey, 'hex') : null
  }

  #isChannelAllowedForStream(stream, channelKey) {
    return this.#getAuthorizedChannelIds(stream).has(
      normalizeChannelKey(channelKey)
    )
  }

  #buildChannelHelloMessages(stream) {
    const authorized = this.#getAuthorizedChannelIds(stream)
    const selectedChannels = this.#channels.filter(channel =>
      authorized.has(channel.channelKey)
    )
    // On the wire a channel is identified only by its public ID.
    const channels = selectedChannels.map(channel => ({
      channelId: channel.channelKey,
      createdAt: channel.createdAt,
      lastMessageAt: channel.lastMessageAt || '',
      memberAddresses: [
        ...(this.#channelLocalMembers.get(channel.channelKey) || []),
      ],
      writerCoreKeys: uniqueStrings([
        ...(channel.writerCoreKeys || []),
        this.#channelLocalCoreKey.get(channel.channelKey),
      ]),
    }))

    return buildChannelHelloMessages(
      {
        v: 2,
        type: 'channel-hello',
        peerId: this.#nodeId(),
        authorName: this.#nodeId().slice(0, 4),
      },
      channels,
      MAX_CHANNEL_FRAME_BYTES
    )
  }

  // Only the first session frame counts; an invalid one lists no features.
  // Signatures (sig1) never depend on this: they are always sent and required.
  #processSessionFrame(stream, message) {
    const record = this.#channelStreams.get(stream)
    if (!record || record.sessionReceived) return
    record.sessionReceived = true
    record.features = sharedFeatures(parseSessionFeatures(message))
  }

  #removeChannelStream(stream) {
    this.#voiceRoutes.clearSource(stream)
    this.#channelStreams.delete(stream)
  }

  #sendChannelScopes(stream) {
    if (!stream || stream.destroyed || stream.writableEnded) {
      this.#removeChannelStream(stream)
      return false
    }
    try {
      for (const topics of chunkChannelScopeTopics(
        this.#getVerifiedChannelTopics(stream)
      )) {
        stream.write(
          b4a.from(
            `${JSON.stringify({ v: 2, type: 'channel-scope', topics })}\n`
          )
        )
      }
      return true
    } catch {
      this.#removeChannelStream(stream)
      return false
    }
  }

  #sendChannelHello(stream, options = {}) {
    if (!stream || stream.destroyed || stream.writableEnded) {
      this.#removeChannelStream(stream)
      return false
    }
    if (options.sendScope !== false) {
      if (!this.#sendChannelProofChallenge(stream)) return false
      if (!this.#sendChannelScopes(stream)) return false
      if (!this.#sendAvailableChannelProofs(stream)) return false
    }
    if (this.#getAuthorizedChannelIds(stream).size === 0) return true
    try {
      for (const message of this.#buildChannelHelloMessages(stream)) {
        stream.write(b4a.from(`${JSON.stringify(message)}\n`))
      }
      return true
    } catch {
      this.#removeChannelStream(stream)
      return false
    }
  }

  #broadcastChannelHello() {
    for (const stream of [...this.#channelStreams.keys()]) {
      this.#sendChannelHello(stream)
    }
  }

  #sendChannelFrame(stream, frame) {
    if (!stream || stream.destroyed || stream.writableEnded) {
      this.#removeChannelStream(stream)
      return false
    }
    if (!this.#isChannelAllowedForStream(stream, frame.body.channelId))
      return true
    try {
      stream.write(b4a.from(JSON.stringify(frame) + '\n'))
      return true
    } catch {
      this.#removeChannelStream(stream)
      return false
    }
  }

  #sendCurrentChannelPresence(stream) {
    this.#pruneStaleChannelPresence()
    for (const sessions of this.#channelPresenceSessions.values()) {
      for (const session of sessions.values()) {
        if (session.frame) this.#sendChannelFrame(stream, session.frame)
      }
    }
  }

  #broadcastChannelPresence(event) {
    for (const stream of [...this.#channelStreams.keys()]) {
      this.#sendChannelFrame(stream, event)
    }
  }

  #normalizePresenceSessionId(sessionId) {
    const value = String(sessionId || 'default')
      .trim()
      .slice(0, 120)
    return value || 'default'
  }

  #normalizePresenceSourceId(options = {}) {
    const sourceId = String(options.sourceId || '').trim()
    if (sourceId) return sourceId.slice(0, 160)
    const sourcePeerId = String(options.sourcePeerId || '').trim()
    if (sourcePeerId) return `peer:${sourcePeerId}`.slice(0, 180)
    return 'local'
  }

  #getPresenceSessionKey(options = {}) {
    return [
      this.#normalizePresenceSourceId(options),
      normalizeChannelPresenceAddress(options.address),
      this.#normalizePresenceSessionId(options.sessionId),
    ].join(':')
  }

  #getChannelPresenceSessionMap(channelKey) {
    if (!this.#channelPresenceSessions.has(channelKey)) {
      this.#channelPresenceSessions.set(channelKey, new Map())
    }
    return this.#channelPresenceSessions.get(channelKey)
  }

  #getChannelPresenceProfileMap(channelKey) {
    if (!this.#channelPresenceProfiles.has(channelKey)) {
      this.#channelPresenceProfiles.set(channelKey, new Map())
    }
    return this.#channelPresenceProfiles.get(channelKey)
  }

  #isChannelPresenceAddressOnline(channelKey, address) {
    const normalizedAddress = normalizeChannelPresenceAddress(address)
    if (!normalizedAddress) return false
    const sessions = this.#channelPresenceSessions.get(channelKey)
    if (!sessions) return false
    return [...sessions.values()].some(
      session => session.address === normalizedAddress
    )
  }

  #getChannelPresenceList(channelKey) {
    const sessions = this.#channelPresenceSessions.get(channelKey)
    if (!sessions) return []
    const addresses = uniqueStrings(
      [...sessions.values()].map(session => session.address)
    )
    return addresses
      .map(address => this.#formatChannelPresence(channelKey, address))
      .filter(Boolean)
  }

  #formatChannelPresence(
    channelKey,
    address,
    status = 'online',
    eventSessionId = ''
  ) {
    const normalizedAddress = normalizeChannelPresenceAddress(address)
    if (!normalizedAddress) return null
    const sessions = [
      ...(this.#channelPresenceSessions.get(channelKey)?.values() || []),
    ].filter(session => session.address === normalizedAddress)
    const profile = this.#channelPresenceProfiles
      .get(channelKey)
      ?.get(normalizedAddress)
    const lastSeen = Math.max(
      0,
      Number(profile?.lastSeen) || 0,
      ...sessions.map(session => Number(session.lastSeen) || 0)
    )
    return {
      channelKey,
      channelId:
        this.#channels.find(channel => channel.channelKey === channelKey)
          ?.channelId || channelKey,
      address: normalizedAddress,
      displayName: profile?.displayName || undefined,
      avatar: profile?.avatar || undefined,
      profileUpdatedAt: profile?.profileUpdatedAt || undefined,
      lastSeen,
      online: sessions.length > 0,
      local: sessions.some(session => session.local),
      status,
      sessionId:
        eventSessionId ||
        sessions.find(session => session.address === normalizedAddress)
          ?.sessionId ||
        'default',
    }
  }

  #upsertChannelPresenceProfile(
    channelKey,
    address,
    options = {},
    now = Date.now()
  ) {
    const normalizedAddress = normalizeChannelPresenceAddress(address)
    if (!normalizedAddress) return false
    const hasDisplayName = Object.prototype.hasOwnProperty.call(
      options,
      'displayName'
    )
    const hasAvatar = Object.prototype.hasOwnProperty.call(options, 'avatar')
    const profileUpdatedAt = Number(options.profileUpdatedAt)
    const hasProfileUpdatedAt =
      Number.isFinite(profileUpdatedAt) && profileUpdatedAt > 0
    if (!hasDisplayName && !hasAvatar && !hasProfileUpdatedAt) return false

    const profiles = this.#getChannelPresenceProfileMap(channelKey)
    const previous = profiles.get(normalizedAddress)
    const nextUpdatedAt = hasProfileUpdatedAt
      ? Math.floor(profileUpdatedAt)
      : now
    if (
      previous?.profileUpdatedAt &&
      hasProfileUpdatedAt &&
      nextUpdatedAt < previous.profileUpdatedAt
    ) {
      return false
    }

    const next = {
      address: normalizedAddress,
      displayName: previous?.displayName || '',
      avatar: previous?.avatar || '',
      profileUpdatedAt: nextUpdatedAt,
      lastSeen: now,
    }
    if (hasDisplayName) {
      next.displayName = normalizeChannelPresenceDisplayName(
        options.displayName,
        normalizedAddress
      )
    }
    if (hasAvatar) {
      next.avatar = normalizeChannelPresenceAvatar(options.avatar)
    }

    const changed =
      !previous ||
      previous.displayName !== next.displayName ||
      previous.avatar !== next.avatar ||
      previous.profileUpdatedAt !== next.profileUpdatedAt
    profiles.set(normalizedAddress, next)
    return changed
  }

  #upsertChannelPresenceSession(channel, options = {}) {
    const address = normalizeChannelPresenceAddress(options.address)
    if (!address) return null
    const now = Number(options.lastSeen) || Date.now()
    const channelKey = channel.channelKey
    const wasOnline = this.#isChannelPresenceAddressOnline(channelKey, address)
    const session = {
      sessionId: this.#normalizePresenceSessionId(options.sessionId),
      sourceId: this.#normalizePresenceSourceId(options),
      address,
      channelKey,
      lastSeen: now,
      frame: options.frame,
      local: options.local === true,
      sourcePeerId: String(options.sourcePeerId || '').trim(),
    }
    this.#getChannelPresenceSessionMap(channelKey).set(
      this.#getPresenceSessionKey(session),
      session
    )
    const profileChanged = this.#upsertChannelPresenceProfile(
      channelKey,
      address,
      options,
      now
    )
    if (!wasOnline) {
      return this.#formatChannelPresence(channelKey, address, 'online')
    }
    if (profileChanged) {
      return this.#formatChannelPresence(channelKey, address, 'profile')
    }
    return null
  }

  #touchChannelPresenceSession(channel, options = {}) {
    const address = normalizeChannelPresenceAddress(options.address)
    if (!address) return null
    const channelKey = channel.channelKey
    const sessionKey = this.#getPresenceSessionKey({
      ...options,
      address,
    })
    const sessions = this.#getChannelPresenceSessionMap(channelKey)
    const existing = sessions.get(sessionKey)
    if (!existing) {
      return this.#upsertChannelPresenceSession(channel, {
        ...options,
        address,
      })
    }
    existing.frame = options.frame
    existing.lastSeen = Number(options.lastSeen) || Date.now()
    sessions.set(sessionKey, existing)
    return null
  }

  #updateChannelPresenceProfile(channel, options = {}) {
    const address = normalizeChannelPresenceAddress(options.address)
    if (!address) return null
    const now = Number(options.lastSeen) || Date.now()
    const changed = this.#upsertChannelPresenceProfile(
      channel.channelKey,
      address,
      options,
      now
    )
    if (
      changed &&
      this.#isChannelPresenceAddressOnline(channel.channelKey, address)
    ) {
      return this.#formatChannelPresence(channel.channelKey, address, 'profile')
    }
    return null
  }

  #removeChannelPresenceSessions(channelKey, options = {}) {
    const address = normalizeChannelPresenceAddress(options.address)
    const sourceId = this.#normalizePresenceSourceId(options)
    const sessionId = options.sessionId
      ? this.#normalizePresenceSessionId(options.sessionId)
      : ''
    const sessions = this.#channelPresenceSessions.get(channelKey)
    if (!sessions || (!address && !sourceId)) return []

    const touchedAddresses = new Set()
    const lastSessionByAddress = new Map()
    for (const [key, session] of [...sessions]) {
      if (address && session.address !== address) continue
      if (sourceId && session.sourceId !== sourceId) continue
      if (sessionId && session.sessionId !== sessionId) continue
      touchedAddresses.add(session.address)
      lastSessionByAddress.set(session.address, session)
      sessions.delete(key)
    }
    if (sessions.size === 0) {
      this.#channelPresenceSessions.delete(channelKey)
    }

    return [...touchedAddresses]
      .filter(item => !this.#isChannelPresenceAddressOnline(channelKey, item))
      .map(item =>
        this.#formatChannelPresence(
          channelKey,
          item,
          'offline',
          lastSessionByAddress.get(item)?.sessionId
        )
      )
      .filter(Boolean)
  }

  #clearChannelPresenceForChannel(channelKey) {
    this.#channelPresenceSessions.delete(channelKey)
    this.#channelPresenceProfiles.delete(channelKey)
  }

  #removeChannelPresenceSessionsBySource(sourceId) {
    const normalizedSourceId = String(sourceId || '').trim()
    if (!normalizedSourceId) return []
    const events = []
    for (const [channelKey, sessions] of [...this.#channelPresenceSessions]) {
      const touchedAddresses = new Set()
      const lastSessionByAddress = new Map()
      for (const [key, session] of [...sessions]) {
        if (session.sourceId !== normalizedSourceId) continue
        touchedAddresses.add(session.address)
        lastSessionByAddress.set(session.address, session)
        sessions.delete(key)
      }
      if (sessions.size === 0) {
        this.#channelPresenceSessions.delete(channelKey)
      }
      for (const address of touchedAddresses) {
        if (!this.#isChannelPresenceAddressOnline(channelKey, address)) {
          const event = this.#formatChannelPresence(
            channelKey,
            address,
            'offline',
            lastSessionByAddress.get(address)?.sessionId
          )
          if (event) events.push(event)
        }
      }
    }
    return events
  }

  #pruneStaleChannelPresence(now = Date.now()) {
    const events = []
    for (const [channelKey, sessions] of [...this.#channelPresenceSessions]) {
      const touchedAddresses = new Set()
      const lastSessionByAddress = new Map()
      for (const [key, session] of [...sessions]) {
        if (now - session.lastSeen <= this.#channelPresenceTimeoutMs) continue
        touchedAddresses.add(session.address)
        lastSessionByAddress.set(session.address, session)
        sessions.delete(key)
      }
      if (sessions.size === 0) {
        this.#channelPresenceSessions.delete(channelKey)
      }
      for (const address of touchedAddresses) {
        if (!this.#isChannelPresenceAddressOnline(channelKey, address)) {
          const event = this.#formatChannelPresence(
            channelKey,
            address,
            'offline',
            lastSessionByAddress.get(address)?.sessionId
          )
          if (event) events.push(event)
        }
      }
    }
    return events
  }

  #startChannelPresenceSweeper() {
    if (this.#channelPresenceSweepTimer) return
    this.#channelPresenceSweepTimer = setInterval(() => {
      // Losing or finding the first DHT nodes has no event of its own.
      if (this.#networkOnline() !== this.#lastNetworkOnline) {
        this.#emitNetworkStatus()
      }
      const events = this.#pruneStaleChannelPresence()
      if (events.length > 0) {
        this.#send('channel.presence', {
          presence: events[events.length - 1],
          snapshot: this.getSnapshot(),
        })
        this.#emitSnapshot()
      }
    }, this.#channelPresenceSweepMs)
    this.#channelPresenceSweepTimer.unref?.()
  }

  #clearChannelPresenceRuntime() {
    if (this.#channelPresenceSweepTimer) {
      clearInterval(this.#channelPresenceSweepTimer)
      this.#channelPresenceSweepTimer = null
    }
    this.#channelPresenceSessions.clear()
    this.#channelPresenceProfiles.clear()
  }

  #emitChannelPresenceSnapshot(event = null) {
    this.#send('channel.presence', {
      presence: event,
      snapshot: this.getSnapshot(),
    })
    this.#emitSnapshot()
  }

  #processChannelScopeMessage(stream, msg) {
    if (msg.type !== 'channel-scope') return false
    if (
      !Array.isArray(msg.topics) ||
      msg.topics.length > MAX_CHANNEL_SCOPE_TOPICS_PER_FRAME
    ) {
      throw new RangeError('Invalid channel scope frame')
    }

    const record = this.#channelStreams.get(stream)
    if (!record) return true
    const topicMap = this.#getChannelTopicMap()
    for (const topicHex of normalizeChannelScopeTopics(msg.topics)) {
      if (!topicMap.has(topicHex)) continue
      record.remoteClaimedTopics.add(topicHex)
    }
    this.#sendAvailableChannelProofs(stream)
    return true
  }

  #processChannelProofChallengeMessage(stream, msg) {
    if (msg.type !== 'channel-challenge') return false
    const record = this.#channelStreams.get(stream)
    if (!record) return true

    const challenge = normalizeChannelProofChallenge(msg.challenge)
    if (!challenge) return true
    if (record.remoteChallenge && record.remoteChallenge !== challenge) {
      return true
    }
    record.remoteChallenge = challenge
    this.#sendAvailableChannelProofs(stream)
    return true
  }

  #processChannelProofMessage(stream, msg) {
    if (msg.type !== 'channel-proof') return false
    const record = this.#channelStreams.get(stream)
    if (
      !record ||
      normalizeChannelProofChallenge(msg.challenge) !== record.localChallenge ||
      !Array.isArray(msg.proofs) ||
      msg.proofs.length > MAX_CHANNEL_SCOPE_TOPICS_PER_FRAME
    ) {
      return true
    }

    const topicMap = this.#getChannelTopicMap()
    const expectedTopics = new Set([
      ...this.#getVerifiedChannelTopics(stream),
      ...record.remoteClaimedTopics,
    ])
    const { localPublicKey, remotePublicKey } =
      this.#getChannelProofPublicKeys(stream)
    let changed = false
    for (const item of msg.proofs) {
      const [topic] = normalizeChannelScopeTopics([item?.topic])
      if (
        !topic ||
        !expectedTopics.has(topic) ||
        record.authorizedTopics.has(topic)
      ) {
        continue
      }
      const channelKeys = topicMap.get(topic) || []
      const valid = [...channelKeys].some(channelKey => {
        const key = this.#channelSecretKey(channelKey)
        return (
          key &&
          verifyChannelProof(
            {
              key,
              topic,
              challenge: record.localChallenge,
              proverPublicKey: remotePublicKey,
              verifierPublicKey: localPublicKey,
            },
            String(item?.proof || '')
          )
        )
      })
      if (!valid) continue
      record.authorizedTopics.add(topic)
      changed = true
    }

    if (changed) {
      this.#sendChannelHello(stream, { sendScope: false })
      this.#sendCurrentChannelPresence(stream)
    }
    return true
  }

  #processChannelPresenceMessage(stream, msg, sourceId) {
    const channel = this.#channels.find(
      item => item.channelKey === msg.body?.channelId
    )
    if (
      !channel ||
      !this.#isChannelAllowedForStream(stream, channel.channelKey)
    )
      return
    if (!readSignedPresenceFrame(msg, { channelId: channel.channelKey })) return
    const event = this.#applyPresence(
      channel,
      msg.body,
      presenceSession(msg.body, sourceId)
    )
    this.#emitChannelPresenceSnapshot(event)
  }

  async #processChannelHelloMessage(stream, msg) {
    if (msg.type !== 'channel-hello') return null
    const peerId = String(msg.peerId || '').trim()
    if (!peerId || peerId === this.#nodeId()) return null

    const authorized = this.#getAuthorizedChannelIds(stream)
    // v2: channelId on the wire is the 64-hex public channel ID.
    const remoteChannels = (Array.isArray(msg.channels) ? msg.channels : [])
      .filter(channel => channel && typeof channel === 'object')
      .map(channel => ({
        channelKey: normalizeChannelKey(channel.channelId),
        writerCoreKeys: Array.isArray(channel.writerCoreKeys)
          ? channel.writerCoreKeys
          : [],
      }))
      .filter(
        channel =>
          HEX_64_REGEX.test(channel.channelKey) &&
          authorized.has(channel.channelKey)
      )
    if (remoteChannels.length === 0) return null

    let writerKeysChanged = false
    for (const remoteChannel of remoteChannels) {
      const localChannel = this.#channels.find(
        channel => channel.channelKey === remoteChannel.channelKey
      )
      if (!localChannel) continue

      const peers = this.#channelPeers.get(localChannel.channelKey)
      // A channel with a peer again is no longer quiet: losing it refreshes.
      this.#channelQuietUntil.delete(localChannel.channelKey)
      if (peers) {
        peers.set(peerId, {
          peerId,
          authorName: msg.authorName,
          lastSeen: Date.now(),
        })
      }

      if (
        await this.#mergeChannelWriterCoreKeys(
          localChannel,
          remoteChannel.writerCoreKeys
        )
      ) {
        writerKeysChanged = true
      }
    }
    // Pass newly learned writer cores on, so peers connected only through
    // this node also learn them (chat.md §4).
    if (writerKeysChanged) this.#broadcastChannelHello()

    this.#send('channel.status', {
      peerId,
      snapshot: this.getSnapshot(),
    })
    return peerId
  }

  async #handleChannelConnection(conn, info = {}) {
    const stream = conn
    const presenceSourceId = 'stream:' + b4a.toString(randomBytes(16), 'hex')
    let connectedPeerId = null
    let readBuffer = b4a.alloc(0)
    let closed = false

    this.#channelStreams.set(stream, {
      info,
      remoteClaimedTopics: new Set(),
      authorizedTopics: new Set(),
      proofSentTopics: new Set(),
      localChallenge: '',
      remoteChallenge: '',
      sessionReceived: false,
      features: new Set(),
    })
    // envelope §4.2: the session frame goes out first, once per connection.
    try {
      stream.write(b4a.from(`${JSON.stringify(buildSessionFrame())}\n`))
    } catch {
      this.#removeChannelStream(stream)
      return
    }
    const handleTopic = () => {
      if (!closed) this.#sendChannelHello(stream)
    }
    info?.on?.('topic', handleTopic)
    if (!this.#sendChannelHello(stream)) {
      info?.removeListener?.('topic', handleTopic)
      return
    }
    this.#sendCurrentChannelPresence(stream)
    this.#accountSync?.attachStream(stream)

    stream.on('data', async data => {
      let lines
      try {
        const result = consumeChannelFrames(readBuffer, data)
        readBuffer = result.remainder
        lines = result.frames
      } catch (err) {
        this.#log('warn', `Rejected channel data: ${err.message}`)
        stream.destroy?.()
        return
      }

      for (const line of lines) {
        if (!line) continue
        try {
          const message = JSON.parse(line)
          // envelope §4.1: frames that are not v2 are dropped, not fatal.
          if (!isV2Frame(message)) continue
          if (isSessionFrame(message)) {
            this.#processSessionFrame(stream, message)
            continue
          }
          if (message?.type === ACCOUNT_HELLO_TYPE) {
            await this.#accountSync?.handleMessage(stream, message)
            continue
          }
          if (this.#processChannelScopeMessage(stream, message)) continue
          if (this.#processChannelProofChallengeMessage(stream, message)) {
            continue
          }
          if (this.#processChannelProofMessage(stream, message)) continue
          if (message.type === 'channel-presence') {
            this.#processChannelPresenceMessage(
              stream,
              message,
              presenceSourceId
            )
            continue
          }
          if (message.type === 'channel-voice') {
            this.#processChannelVoiceMessage(stream, message)
            continue
          }
          const peerId = await this.#processChannelHelloMessage(stream, message)
          if (peerId) connectedPeerId = peerId
        } catch (err) {
          this.#log('warn', `Failed to process channel hello: ${err.message}`)
        }
      }
    })

    const cleanup = () => {
      if (closed) return
      closed = true
      info?.removeListener?.('topic', handleTopic)
      this.#removeChannelStream(stream)
      if (connectedPeerId) {
        for (const peers of this.#channelPeers.values())
          peers.delete(connectedPeerId)
      }
      const events =
        this.#removeChannelPresenceSessionsBySource(presenceSourceId)
      if (events.length > 0) {
        this.#send('channel.presence', {
          presence: events[events.length - 1],
          snapshot: this.getSnapshot(),
        })
      }
      this.#send('channel.status', { snapshot: this.getSnapshot() })
      this.#emitSnapshot()
    }

    stream.on('close', cleanup)
    stream.on('error', cleanup)
  }

  #ensureReady() {
    if (
      this.#node.status !== 'ready' ||
      !this.#store ||
      !this.#swarm ||
      !this.#chatSwarm
    ) {
      throw new Error('P2P core is not ready')
    }
  }

  #createFileSource(input) {
    if (input.contentBase64) {
      return { buffer: b4a.from(input.contentBase64, 'base64') }
    }
    if (input.filePath || input.uri) {
      return { filePath: normalizeFileUri(input.filePath || input.uri) }
    }
    throw new Error('File content or file path is required')
  }

  async #getOrCreateDrive(name) {
    if (this.#drives.has(name)) return this.#drives.get(name)
    if (this.#drivePromises.has(name)) return this.#drivePromises.get(name)

    const promise = (async () => {
      const drive = new Hyperdrive(this.#store.namespace(name))
      await drive.ready()
      this.#drives.set(name, drive)
      return drive
    })()

    this.#drivePromises.set(name, promise)
    try {
      return await promise
    } finally {
      this.#drivePromises.delete(name)
    }
  }

  #getCidInfo(cid) {
    const info = getCidInfo(cid)
    return {
      ...info,
      driveName: cidDriveName(this.#cidDriveSecret, info.topic),
    }
  }

  #attachCidDrivePeer(stream) {
    const peer = attachCidDriveChannel(stream, {
      onWant: (topic, proof, from) => {
        this.#answerCidDriveWant(topic, proof, from).catch(() => {})
      },
      onHave: (topic, driveKey) => {
        const topicHex = b4a.toString(topic, 'hex')
        if (!this.#cidDriveWants.has(topicHex)) return
        this.#cidDriveOffers.get(topicHex)?.add(b4a.toString(driveKey, 'hex'))
        for (const wake of this.#cidDriveOfferWaiters) wake()
      },
      onClose: closed => this.#cidDrivePeers.delete(closed),
    })
    if (!peer) return
    this.#cidDrivePeers.add(peer)
    for (const { topic, wantKey } of this.#cidDriveWants.values()) {
      peer.want(topic, wantKey)
    }
  }

  // Answer only for content this node seeds (joined topic plus a holding whose
  // /<cid> is readable from its own drive) and only to a requester whose
  // proof shows it knows the CID digest (file-privacy §4.3).
  async #answerCidDriveWant(topic, proof, peer) {
    const topicHex = b4a.toString(topic, 'hex')
    let cid = null
    for (const [joinedCid, discovery] of this.#discoveries) {
      if (discovery.topic === topicHex) cid = joinedCid
    }
    if (!cid || !this.#holdings.some(holding => holding.cid === cid)) return
    if (!peer.verifyWant(topic, proof, this.#getCidInfo(cid).wantKey)) return
    const drive = await this.#getOrCreateDrive(this.#getCidInfo(cid).driveName)
    if (await this.#hasLocalCidContent(drive, `/${cid}`)) {
      peer.have(topic, drive.key)
    }
  }

  /**
   * Waits for a peer that offers a drive with /<cid>. Keys in `triedKeys` are
   * skipped, and every returned key is added to it; keys in `stalledKeys` are
   * picked only when no other untried key is offered. The caller closes the
   * returned read-only drive.
   */
  async #waitForRemoteCidDrive(
    cid,
    timeout,
    transferId,
    triedKeys,
    stalledKeys = new Map()
  ) {
    const { topic, topicHex, wantKey } = this.#getCidInfo(cid)
    // This node's own drive is only written after verification; it is tried
    // first, is not closed by the caller, and goes through the same CID check.
    const own = await this.#getOrCreateDrive(this.#getCidInfo(cid).driveName)
    const ownKeyHex = b4a.toString(own.key, 'hex')
    if (
      !triedKeys.has(ownKeyHex) &&
      (await this.#hasLocalCidContent(own, `/${cid}`))
    ) {
      triedKeys.add(ownKeyHex)
      const entry = await own.entry(`/${cid}`, { wait: false })
      if (entry) return { drive: own, entry, keyHex: ownKeyHex, local: true }
    }
    const deadline = Date.now() + Math.max(0, Number(timeout) || 0)
    const offers = this.#cidDriveOffers.get(topicHex) || new Set()
    this.#cidDriveOffers.set(topicHex, offers)
    const pendingWant = this.#cidDriveWants.get(topicHex) || {
      topic,
      wantKey,
      count: 0,
    }
    pendingWant.count += 1
    this.#cidDriveWants.set(topicHex, pendingWant)
    let lastWantAt = 0
    let lastLookupAt = Date.now()

    try {
      while (Date.now() < deadline) {
        this.#assertDownloadActive(transferId)
        if (Date.now() - lastWantAt >= DRIVE_UPDATE_INTERVAL) {
          lastWantAt = Date.now()
          for (const peer of this.#cidDrivePeers) peer.want(topic, wantKey)
        }

        const untried = [...offers].filter(key => !triedKeys.has(key))
        const keyHex = untried.find(key => !stalledKeys.has(key)) ?? untried[0]
        // Hyperswarm looks a topic up again only every 10 minutes. A seed
        // that announced after our first lookup (e.g. a link shared right
        // after publishing) would never be found within the timeout.
        if (!keyHex && Date.now() - lastLookupAt >= TOPIC_LOOKUP_INTERVAL) {
          lastLookupAt = Date.now()
          this.#discoveries
            .get(cid)
            ?.discovery.refresh()
            .catch(() => {})
        }
        if (!keyHex) {
          const hasPeers = this.#peerCount() > 0
          const elapsed = Math.round((deadline - Date.now()) / 1000)
          const received = this.#transfers.find(
            item => item.id === transferId
          )?.completedBytes
          this.#patchTransfer(transferId, {
            // Looking for another seed midway keeps the progress reached.
            ...(received ? {} : { progress: hasPeers ? 15 : 10 }),
            message: hasPeers
              ? `Waiting for seeds (${elapsed}s)`
              : `Finding peers (${elapsed}s)`,
          })
          await new Promise(resolve => {
            const wake = () => {
              clearTimeout(timer)
              this.#cidDriveOfferWaiters.delete(wake)
              resolve()
            }
            const timer = setTimeout(wake, DOWNLOAD_POLL_INTERVAL_MIN)
            this.#cidDriveOfferWaiters.add(wake)
          })
          continue
        }
        triedKeys.add(keyHex)

        const drive = new Hyperdrive(
          this.#store.session(),
          b4a.from(keyHex, 'hex')
        )
        try {
          await drive.ready()
          const entry = await this.#waitForDriveEntry(
            drive,
            `/${cid}`,
            Math.min(STREAM_READ_TIMEOUT, deadline - Date.now()),
            transferId
          )
          if (entry) return { drive, entry, keyHex }
        } catch (err) {
          if (this.#cancelledDownloads.has(transferId)) {
            await drive.close().catch(() => {})
            throw err
          }
        }
        await drive.close().catch(() => {})
      }
      return null
    } finally {
      pendingWant.count -= 1
      if (pendingWant.count <= 0) {
        this.#cidDriveWants.delete(topicHex)
        this.#cidDriveOffers.delete(topicHex)
      }
    }
  }

  async #clearLocalCidContent(cid, driveName) {
    try {
      const drive = await this.#getOrCreateDrive(driveName)
      // Hyperdrive metadata is replicated; del() would publish a tombstone to peers.
      const driveKeys = [`/${cid}`]
      // The subfolders of a shared folder's list.
      for await (const entry of drive.list('/.unixfs')) {
        driveKeys.push(entry.key)
      }
      for (const driveKey of driveKeys) {
        const error = await freeDriveEntry(
          drive,
          driveKey,
          storedBytesExcept(this.#holdings, cid)
        )
        if (error) {
          this.#log(
            'warn',
            `Failed to free the space of ${cid.slice(0, 16)}: ${error.message}`
          )
        }
      }
    } catch {
      // Content may not exist locally.
    }
  }

  async #hasLocalCidContent(drive, driveKey) {
    try {
      const entry = await drive.entry(driveKey, { wait: false })
      return Boolean(entry?.value?.blob) && (await drive.has(driveKey))
    } catch {
      return false
    }
  }

  async #restoreHolding(cid) {
    const { driveName } = this.#getCidInfo(cid)
    const drive = await this.#getOrCreateDrive(driveName)
    if (!(await this.#hasLocalCidContent(drive, `/${cid}`))) {
      this.#setSeedState(cid, {
        status: 'error',
        localAvailable: false,
        error: 'Local CID content is missing; publish or download it again',
      })
      return
    }
    await this.#joinCidTopic(cid)
  }

  async #joinCidTopic(cid) {
    const { topic, topicHex, driveName } = this.#getCidInfo(cid)

    this.#setSeedState(cid, {
      status: 'joining',
      topic: topicHex,
      driveName,
      error: '',
    })

    const drive = await this.#getOrCreateDrive(driveName)
    const localAvailable = await this.#hasLocalCidContent(drive, `/${cid}`)

    const existing = this.#discoveries.get(cid)
    if (existing) {
      this.#setSeedState(cid, {
        status: localAvailable ? 'active' : 'joining',
        localAvailable,
        topic: topicHex,
        driveName,
        error: '',
      })
      if (localAvailable && !existing.server) {
        existing.server = true
        this.#watchAnnouncement(
          cid,
          existing,
          existing.discovery.refresh(SEED_JOIN_OPTIONS)
        )
      }
      return existing
    }

    const options = localAvailable ? SEED_JOIN_OPTIONS : LOOKUP_JOIN_OPTIONS
    const discovery = this.#swarm.join(topic, options)
    const record = { discovery, topic: topicHex, driveName, ...options }
    this.#discoveries.set(cid, record)
    this.#setSeedState(cid, {
      status: localAvailable ? 'active' : 'joining',
      localAvailable,
      topic: topicHex,
      driveName,
      error: '',
    })

    this.#watchAnnouncement(cid, record, discovery.flushed?.())
    return record
  }

  #watchAnnouncement(cid, record, flushed) {
    const warnIncompleteAnnouncement = () => {
      if (
        this.#discoveries.get(cid) !== record ||
        !this.#swarm ||
        this.#swarm.destroyed
      )
        return
      this.#log('warn', `CID topic announcement did not complete: ${cid}`)
    }
    flushed?.then(announced => {
      if (announced === false) warnIncompleteAnnouncement()
      else this.#emitSnapshot()
    }, warnIncompleteAnnouncement)
  }

  async #waitForDriveEntry(drive, driveKey, timeout, transferId) {
    const startedAt = Date.now()
    let pollInterval = DOWNLOAD_POLL_INTERVAL_MIN
    let lastDriveUpdate = 0

    while (Date.now() - startedAt < timeout) {
      this.#assertDownloadActive(transferId)
      const now = Date.now()
      if (now - lastDriveUpdate > DRIVE_UPDATE_INTERVAL) {
        lastDriveUpdate = now
        await drive.update().catch(() => {})
      }

      const entry = await drive.entry(driveKey).catch(() => null)
      if (entry) return entry

      const hasPeers = this.#peerCount() > 0
      const elapsed = Math.round((Date.now() - startedAt) / 1000)
      this.#patchTransfer(transferId, {
        progress: hasPeers ? 15 : 10,
        message: hasPeers
          ? `Syncing metadata (${elapsed}s)`
          : `Finding peers (${elapsed}s)`,
      })

      pollInterval = hasPeers
        ? Math.min(pollInterval + 200, DOWNLOAD_POLL_INTERVAL_MAX)
        : DOWNLOAD_POLL_INTERVAL_MIN
      await sleep(pollInterval)
    }

    this.#assertDownloadActive(transferId)
    await drive.update().catch(() => {})
    return drive.entry(driveKey).catch(() => null)
  }

  #assertDownloadActive(transferId) {
    if (this.#cancelledDownloads.has(transferId)) {
      throw new Error('Download cancelled')
    }
  }

  async #leaveCidTopic(cid) {
    const { topic } = getCidInfo(cid)
    const existing = this.#discoveries.get(cid)
    if (!existing) {
      this.#clearSeedState(cid)
      return
    }

    await this.#swarm.leave(topic).catch(() => {})
    this.#discoveries.delete(cid)
    this.#clearSeedState(cid)
  }

  #normalizeHolding(record = {}) {
    const { cid, topicHex, driveName } = this.#getCidInfo(record.cid)
    const size = Number(record.size)
    if (!Number.isFinite(size) || size < 0) {
      throw new Error('Holding size must be a non-negative number')
    }
    return {
      cid,
      fileName: sanitizeLibraryName(record.fileName || cid),
      size,
      topic: topicHex,
      driveName,
      localPath: normalizeFileUri(record.localPath || ''),
      source: record.source === 'downloaded' ? 'downloaded' : 'published',
      createdAt: record.createdAt || nowIso(),
      updatedAt: record.updatedAt || nowIso(),
      accounts: normalizeItemAccounts(record.accounts),
      // The phone holds folder lists only for folders it shares.
      ...(record.kind === 'collection'
        ? {
            kind: 'collection',
            folderShare: true,
            fileCount: Number(record.fileCount) || 0,
          }
        : {}),
    }
  }

  #upsertHolding(record) {
    const holding = this.#normalizeHolding(record)
    const index = this.#holdings.findIndex(item => item.cid === holding.cid)
    const now = nowIso()
    const next =
      index === -1
        ? { ...holding, createdAt: now, updatedAt: now, accounts: null }
        : {
            ...this.#holdings[index],
            ...holding,
            updatedAt: now,
            accounts: this.#holdings[index].accounts,
          }
    const settings = claimItem(next, this.#currentAccount())
    settings.fileName = next.fileName
    settings.source = next.source
    settings.createdAt ||= next.createdAt

    if (index === -1) {
      this.#holdings.unshift(next)
    } else {
      this.#holdings[index] = next
    }
    this.#matchAccountFile(next)

    this.#saveHoldings()
    this.#emitSnapshot()
    return next
  }

  #removeHolding(cid) {
    const result = removeHoldingRecord(this.#holdings, cid)
    if (!result.removed) return false
    this.#holdings = result.holdings
    this.#saveHoldings()
    this.#clearSeedState(cid)
    return true
  }

  /** The held file under the name and origin the current account gave it. */
  #holdingView(holding, account = this.#currentAccount()) {
    return { ...holding, ...itemSettings(holding, account) }
  }

  #claimHolding(holding, { fileName, source }) {
    const account = this.#currentAccount()
    if (ownsItem(holding, account)) return
    const settings = claimItem(holding, account)
    settings.fileName ||= sanitizeLibraryName(fileName || holding.cid)
    settings.source ||= source === 'published' ? 'published' : 'downloaded'
    settings.createdAt ||= nowIso()
    this.#matchAccountFile(holding)
    this.#saveHoldings()
  }

  #toMobileHolding(record) {
    const holding = this.#holdingView(record)
    const seedState = this.#seedStates.get(holding.cid)
    const status =
      seedState?.status ||
      (this.#discoveries.has(holding.cid) ? 'active' : 'queued')

    return {
      cid: holding.cid,
      fileName: holding.fileName,
      size: holding.size,
      status,
      localAvailable: seedState?.localAvailable === true,
      topicJoined: status === 'active' && this.#discoveries.has(holding.cid),
      peerCount: this.#peerCount(),
      source: holding.source,
      shareLink: buildMostLink(holding.cid, holding.fileName),
      localPath: holding.localPath || '',
      starred: holding.starred === true,
      ...(holding.kind === 'collection'
        ? {
            kind: 'collection',
            folderShare: true,
            fileCount: holding.fileCount,
          }
        : {}),
    }
  }

  #toMobileChannel(channel) {
    const settings = itemSettings(channel, this.#currentAccount())
    return {
      ...formatChannelForResponse(
        channel,
        countChannelPeers(
          this.#channelPeers.get(channel.channelKey)?.size || 0,
          this.#channelCores.get(channel.channelKey)?.values() || []
        )
      ),
      remark: settings?.remark || '',
      pinned: settings?.pinned === true,
    }
  }

  #cacheChannelMessages(channelKey, messages = []) {
    const normalized = sortChannelMessages(messages, CHANNEL_MESSAGE_LIMIT, 0)
    this.#channelMessageCache.set(channelKey, normalized)
  }

  #snapshotChannelMessages(visible) {
    return Object.fromEntries(
      [...this.#channelMessageCache.entries()]
        .filter(([channelKey]) => visible.has(channelKey))
        .map(([channelKey, messages]) => [
          channelKey,
          messages.map(message => ({ ...message })),
        ])
    )
  }

  #snapshotChannelPresence(visible) {
    return Object.fromEntries(
      [...this.#channelPresenceSessions.keys()]
        .filter(channelKey => visible.has(channelKey))
        .map(channelKey => [
          channelKey,
          this.#getChannelPresenceList(channelKey).map(presence => ({
            ...presence,
          })),
        ])
    )
  }

  #upsertTransfer(transfer) {
    const index = this.#transfers.findIndex(item => item.id === transfer.id)
    const next = {
      id: transfer.id,
      kind: transfer.kind,
      status: transfer.status,
      fileName: transfer.fileName,
      cid: transfer.cid,
      link: transfer.link,
      selectedFiles: transfer.selectedFiles,
      unavailablePaths: transfer.unavailablePaths,
      background: transfer.background,
      progress: transfer.progress,
      message: transfer.message,
      phase: transfer.phase ?? this.#transfers[index]?.phase,
      totalBytes: transfer.totalBytes ?? this.#transfers[index]?.totalBytes,
      completedBytes:
        transfer.completedBytes ?? this.#transfers[index]?.completedBytes,
      account: this.#transfers[index]?.account ?? this.#currentAccount(),
    }

    if (index === -1) {
      this.#transfers.unshift(next)
      const active = this.#transfers.filter(item => item.status === 'running')
      const history = this.#transfers.filter(item => item.status !== 'running')
      this.#transfers = [...active, ...history.slice(0, 20)]
    } else {
      this.#transfers[index] = {
        ...this.#transfers[index],
        ...next,
      }
    }

    this.#saveTransfers()
    this.#emitSnapshot()
    return this.#transfers.find(item => item.id === transfer.id)
  }

  #saveTransfers() {
    atomicWrite(
      path.join(this.#storagePath, TRANSFERS_FILE),
      JSON.stringify(this.#transfers, null, 2)
    )
  }

  #patchTransfer(id, patch) {
    const current = this.#transfers.find(item => item.id === id)
    if (!current) return null
    return this.#upsertTransfer({
      ...current,
      ...patch,
    })
  }

  #setSeedState(cid, patch) {
    const current = this.#seedStates.get(cid) || {}
    this.#seedStates.set(cid, {
      ...current,
      ...patch,
      updatedAt: nowIso(),
    })
    this.#emitSnapshot()
  }

  #clearSeedState(cid) {
    this.#seedStates.delete(cid)
    this.#emitSnapshot()
  }

  #loadTransfers() {
    const filePath = path.join(this.#storagePath, TRANSFERS_FILE)
    try {
      if (!fs.existsSync(filePath)) return []
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'))
      if (!Array.isArray(parsed)) return []
      const transfers = parsed
        .filter(
          record =>
            record &&
            typeof record.id === 'string' &&
            ['publish', 'download'].includes(record.kind) &&
            [
              'running',
              'queued',
              'waitingCore',
              'completed',
              'failed',
            ].includes(record.status)
        )
        .map(record => {
          const interrupted = ['running', 'queued', 'waitingCore'].includes(
            record.status
          )
          return {
            id: record.id,
            kind: record.kind,
            status: interrupted ? 'failed' : record.status,
            fileName: sanitizeLibraryName(record.fileName),
            phase: ['downloading', 'verifying', 'completed'].includes(
              record.phase
            )
              ? record.phase
              : undefined,
            totalBytes:
              Number.isSafeInteger(record.totalBytes) && record.totalBytes >= 0
                ? record.totalBytes
                : undefined,
            completedBytes:
              Number.isSafeInteger(record.completedBytes) &&
              record.completedBytes >= 0
                ? record.completedBytes
                : undefined,
            cid: typeof record.cid === 'string' ? record.cid : undefined,
            link: typeof record.link === 'string' ? record.link : undefined,
            selectedFiles: Array.isArray(record.selectedFiles)
              ? record.selectedFiles
              : undefined,
            unavailablePaths: Array.isArray(record.unavailablePaths)
              ? record.unavailablePaths
              : undefined,
            progress: interrupted
              ? 0
              : Math.max(0, Math.min(100, Number(record.progress) || 0)),
            message: interrupted
              ? 'Transfer interrupted by core restart; retry to continue'
              : String(record.message || ''),
            account:
              typeof record.account === 'string' ? record.account : undefined,
          }
        })
        .slice(0, 20)
      atomicWrite(filePath, JSON.stringify(transfers, null, 2))
      return transfers
    } catch (err) {
      this.#log('warn', `Failed to load transfers: ${err.message}`)
      return []
    }
  }

  // F3: a crash after a download is saved but before its holding is written
  // leaves a file nothing points at; drop it while the core owns the folder.
  #removeStrayDownloads() {
    let names = []
    try {
      names = fs.readdirSync(this.#downloadPath)
    } catch (err) {
      if (err.code !== 'ENOENT') return
    }
    if (names.length === 0) {
      this.#createHoldingsList()
      return
    }
    // Only with a holdings list read in full: a missing or unreadable one
    // would make every saved file look stray, and data is never removed
    // silently.
    if (!this.#holdingsLoaded) {
      this.#log('warn', 'Holdings were not read; leaving downloads untouched')
      return
    }
    for (const strayPath of getStrayDownloadPaths(
      names,
      this.#holdings,
      this.#downloadPath,
      path
    )) {
      safeRm(strayPath)
      this.#log(
        'info',
        `Removed unrecorded download ${path.basename(strayPath)}`
      )
    }
  }

  // A new install has no holdings list until its first file is saved. Write
  // an empty one while there are no downloads to lose, so that a list missing
  // later means it was lost, and a first download cut off by a crash is
  // recognized as stray.
  #createHoldingsList() {
    if (fs.existsSync(path.join(this.#storagePath, HOLDINGS_FILE))) return
    try {
      this.#saveHoldings()
    } catch (err) {
      this.#log('warn', `Failed to create the holdings list: ${err.message}`)
    }
  }

  #loadHoldings() {
    const filePath = path.join(this.#storagePath, HOLDINGS_FILE)
    this.#holdingsLoaded = false
    try {
      if (!fs.existsSync(filePath)) return []
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'))
      if (!Array.isArray(parsed)) return []
      const holdings = parsed.map(record => this.#normalizeHolding(record))
      this.#holdingsLoaded = true
      return holdings
    } catch (err) {
      this.#log('warn', `Failed to load holdings: ${err.message}`)
      return []
    }
  }

  #saveHoldings() {
    const filePath = path.join(this.#storagePath, HOLDINGS_FILE)
    atomicWrite(filePath, JSON.stringify(this.#holdings, null, 2))
    this.#scheduleAccountSyncReconcile()
  }

  #loadChannels() {
    const filePath = path.join(this.#storagePath, CHANNELS_FILE)
    try {
      if (!fs.existsSync(filePath)) return []
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'))
      if (!Array.isArray(parsed)) return []
      const loaded = []
      const unrecognized = []
      for (const record of parsed) {
        const channel = normalizeChannelRecord(record)
        if (channel) loaded.push(channel)
        else unrecognized.push(record)
      }
      keepUnrecognizedRecords(filePath, unrecognized)
      return loaded
    } catch (err) {
      this.#log('warn', `Failed to load channels: ${err.message}`)
      return []
    }
  }

  #saveChannels() {
    const filePath = path.join(this.#storagePath, CHANNELS_FILE)
    atomicWrite(filePath, JSON.stringify(this.#channels, null, 2))
    this.#emitSnapshot()
    this.#scheduleAccountSyncReconcile()
  }

  // ---- Account sync (docs/protocol/v2/chat.md §8) ----
  // One account at a time is signed in on the built-in node: it registers
  // its sync key here. This device publishes the groups and held files of
  // that account (account-items.mjs) to the account log and applies groups
  // and file records from the account's other devices.
  // Profile entries are kept in the log but not applied: the app has no
  // editable profile.

  async #startAccountSync() {
    const filePath = path.join(this.#storagePath, ACCOUNT_SYNC_FILE)
    // The log is scanned (and may receive entries) before the core is ready;
    // applying them needs a ready core, so they wait instead of failing and
    // being dropped until the next restart.
    const gate = new Promise(resolve => {
      this.#openAccountSyncGate = resolve
    })
    this.#accountSync = new AccountSyncLog({
      store: this.#store,
      swarm: this.#swarm,
      chatSwarm: this.#chatSwarm,
      b4a,
      secretbox: nacl.secretbox,
      refreshDelays: CHANNEL_JOIN_REFRESH_DELAYS,
      load: () =>
        fs.existsSync(filePath)
          ? JSON.parse(fs.readFileSync(filePath, 'utf8'))
          : null,
      save: state => atomicWrite(filePath, JSON.stringify(state)),
      onChange: event =>
        this.#enqueueAccountSync(async () => {
          await gate
          return this.#applyAccountSyncChange(event)
        }),
    })
    await this.#accountSync.start()
    this.#assignLegacyItems()
    this.#scheduleAccountSyncReconcile()
    this.#scheduleKeepAllFiles()
  }

  /** The signed-in account, or the bucket for items without one. */
  #currentAccount() {
    return this.#accountSync?.addresses().at(-1) || LOCAL_ACCOUNT
  }

  #visibleChannels() {
    const account = this.#currentAccount()
    return this.#channels.filter(channel => itemSettings(channel, account))
  }

  #visibleHoldings() {
    const account = this.#currentAccount()
    return this.#holdings.filter(holding => itemSettings(holding, account))
  }

  /**
   * Records from versions that did not store accounts: they belong to the
   * account signed in now. Signed out there is no telling whose they are, so
   * they stay on this phone without an account.
   */
  #assignLegacyItems() {
    const account = this.#currentAccount()
    const channels = this.#channels.filter(channel => !channel.accounts)
    for (const channel of channels) {
      Object.assign(claimItem(channel, account), {
        remark: channel.remark,
        pinned: channel.pinned,
      })
    }
    const holdings = this.#holdings.filter(holding => !holding.accounts)
    for (const holding of holdings) {
      const { fileName, source, createdAt } = holding
      Object.assign(claimItem(holding, account), {
        fileName,
        source,
        createdAt,
      })
    }
    if (channels.length > 0) this.#saveChannels()
    if (holdings.length > 0) this.#saveHoldings()
  }

  async registerAccountSync(input = {}) {
    this.#ensureReady()
    await this.#accountSync.register(input.address, input.syncKey)
    const address = String(input.address).toLowerCase()
    for (const other of this.#accountSync.addresses()) {
      if (other === address) continue
      await this.#accountSync.unregister(other)
      await this.#cancelBackgroundDownloads(other)
    }
    if (typeof input.keepAllFiles === 'boolean') {
      this.#accountSync.setKeepAllFiles(address, input.keepAllFiles)
    }
    await this.#enqueueAccountSync(() => this.#reconcileAccountSync(address))
    this.#scheduleKeepAllFiles()
    this.#emitSnapshot()
    return this.getAccountSyncStatus({ address })
  }

  /** Without an address: every account, so a guest sees none of their data. */
  async unregisterAccountSync(input = {}) {
    this.#ensureReady()
    const addresses = input.address
      ? [input.address]
      : this.#accountSync.addresses()
    let status = { registered: false }
    for (const address of addresses) {
      status = await this.#accountSync.unregister(address)
      await this.#cancelBackgroundDownloads(address)
    }
    this.#emitSnapshot()
    return status
  }

  /** Finished later, they would be kept for whoever uses the phone next. */
  async #cancelBackgroundDownloads(address) {
    const account = String(address).toLowerCase()
    const transfers = this.#transfers.filter(
      item =>
        item.background && item.status === 'running' && item.account === account
    )
    for (const { cid } of transfers) await this.cancelDownload({ cid })
  }

  /**
   * Gives everything the guest has on this phone to the account they signed
   * in to. Safe to repeat: a second run finds nothing left to move.
   */
  async mergeGuest(input = {}) {
    this.#ensureReady()
    const account = normalizeOwnerAddress(input.account)
    if (!account) throw new Error('A valid account address is required')
    const mergedAt = Date.now()
    const move = items =>
      items.filter(item => mergeGuestItem(item, account, mergedAt)).length
    const groups = move(this.#channels)
    if (groups > 0) this.#saveChannels()
    const files = move(this.#holdings)
    if (files > 0) this.#saveHoldings()
    const transfers = this.#transfers.filter(
      item => item.account === LOCAL_ACCOUNT
    )
    for (const transfer of transfers) transfer.account = account
    if (transfers.length > 0) this.#saveTransfers()
    if (this.#accountSync.has(account)) {
      await this.#enqueueAccountSync(() => this.#reconcileAccountSync(account))
    }
    this.#emitSnapshot()
    return { groups, files }
  }

  // ---- Quick send (docs/protocol/v2/chat.md §8.4) ----

  #requireQuickSendAccount(input = {}) {
    this.#ensureReady()
    const address = String(input.address || '').toLowerCase()
    if (!address || !this.#accountSync?.has(address)) {
      throw new QuickSendError(
        'Account sync is not set up for this account on this device',
        'ACCOUNT_SYNC_REQUIRED'
      )
    }
    return address
  }

  /**
   * Whether this device can serve `cid`: a holding whose content was not
   * found missing. Holdings are checked at `/<cid>` when seeding resumes
   * after start; until then the record stands, once the check fails it no
   * longer does.
   */
  #holds(cid) {
    return (
      this.#visibleHoldings().some(holding => holding.cid === cid) &&
      this.#seedStates.get(cid)?.localAvailable !== false
    )
  }

  listQuickSend(input = {}) {
    const address = this.#requireQuickSendAccount(input)
    const page = pageQuickSendItems(
      this.#accountSync.list(address, { kind: QUICK_SEND_KIND }),
      {
        before: input.before,
        limit: input.limit,
        localDeviceId: this.#accountSync.deviceIdFor(address),
      }
    )
    return {
      ...page,
      items: page.items.map(item =>
        item.type === 'file'
          ? {
              ...item,
              localAvailable: this.#holds(item.cid),
              receiving: this.#quickSendDownloads.has(item.cid),
            }
          : item
      ),
    }
  }

  /** Text (`{text}`) or a file this device holds (`{cid}`). */
  async sendQuickSend(input = {}) {
    const address = this.#requireQuickSendAccount(input)
    const platform = input.platform === 'ios' ? 'ios' : 'android'
    let data
    if (input.cid !== undefined) {
      const record = this.#visibleHoldings().find(
        item => item.cid === input.cid
      )
      const holding = record && this.#holdingView(record, address)
      if (!holding || !this.#holds(holding.cid)) {
        throw new QuickSendError(
          'Publish the file on this device before sending it'
        )
      }
      data = buildQuickSendData({
        type: 'file',
        cid: holding.cid,
        fileName: holding.fileName,
        size: Number(holding.size) || 0,
        platform,
      })
    } else {
      data = buildQuickSendData({ type: 'text', text: input.text, platform })
    }
    const entry = await this.#accountSync.append(address, {
      kind: QUICK_SEND_KIND,
      id: newQuickSendId(randomBytes),
      data,
    })
    this.#quickSendRevision += 1
    this.#emitSnapshot()
    return toQuickSendItem(entry, this.#accountSync.deviceIdFor(address))
  }

  // Random-match Gomoku (docs/protocol/v2/gomoku.md). One game per app:
  // every lobby visit gets its own swarm with a random key pair, never the
  // node's own keys (§2). State changes are pushed as gomoku.state.
  getGomoku() {
    return this.#gomoku ? this.#gomoku.getState() : idleGomokuState()
  }

  startGomoku(input = {}) {
    return this.#ensureGomoku().start(input.mode)
  }

  nextGomoku(input = {}) {
    return this.#ensureGomoku().next(input.mode)
  }

  leaveGomoku() {
    const match = this.#gomoku
    this.#gomoku = null
    match?.destroy()
    return idleGomokuState()
  }

  sendGomokuMessage(input = {}) {
    this.#activeGomoku().send(input.text)
    return this.getGomoku()
  }

  playGomokuMove(input = {}) {
    return this.#activeGomoku().move(input.cell)
  }

  // Ends the game at once and hides the opponent's messages (gomoku.md §6).
  blockGomoku() {
    return this.#activeGomoku().block()
  }

  #activeGomoku() {
    if (!this.#gomoku) throw new GomokuError('No opponent', 'NOT_MATCHED')
    return this.#gomoku
  }

  #ensureGomoku() {
    if (this.#gomoku) return this.#gomoku
    const match = new GomokuMatch({
      createSwarm: () =>
        this.#createSwarm({
          seed: randomBytes(32),
          maxPeers: 16,
          maxParallel: GOMOKU_MAX_PARALLEL,
          bootstrap: this.#bootstrap,
          // DHT nodes already known, so the search need not find them again
          // (gomoku.md §2).
          nodes: this.#chatSwarm?.dht?.toArray?.() ?? [],
          firewall: () => false,
          connectionKeepAlive: 5000,
          relayThrough: this.#relayThrough,
        }),
      Protomux,
      c,
      b4a,
      log: event => this.#log('info', `[Gomoku] ${event}`),
      onUpdate: state => {
        if (this.#gomoku === match) this.#send('gomoku.state', { state })
      },
    })
    this.#gomoku = match
    return match
  }

  async deleteQuickSend(input = {}) {
    const address = this.#requireQuickSendAccount(input)
    const exists =
      isQuickSendId(input.id) &&
      this.#accountSync
        .list(address, { kind: QUICK_SEND_KIND })
        .some(entry => entry.id === input.id)
    if (!exists) {
      throw new QuickSendError('Quick send item not found', 'NOT_FOUND')
    }
    await this.#accountSync.append(address, {
      kind: QUICK_SEND_KIND,
      id: input.id,
      deleted: true,
    })
    this.#quickSendRevision += 1
    this.#emitSnapshot()
  }

  #getQuickSendReceived() {
    if (!this.#quickSendReceived) {
      let text = ''
      try {
        text = fs.readFileSync(
          path.join(this.#storagePath, QUICK_SEND_RECEIVED_FILE),
          'utf8'
        )
      } catch {}
      this.#quickSendReceived = parseAutoReceived(text)
    }
    return this.#quickSendReceived
  }

  #markQuickSendReceived(items) {
    const received = this.#getQuickSendReceived()
    for (const item of items) received.set(item.id, item.sentAt)
    try {
      atomicWrite(
        path.join(this.#storagePath, QUICK_SEND_RECEIVED_FILE),
        serializeAutoReceived(received)
      )
    } catch (err) {
      this.#log(
        'warn',
        `Failed to save auto-received quick send items: ${err.message}`
      )
    }
  }

  /**
   * Fetches small, recent files another device sent (chat.md §8.4), once per
   * item: an item fetched before, or already here when it arrived, is
   * recorded and not fetched again, so a file deleted later stays deleted.
   */
  #autoReceiveQuickSend(address, entries) {
    const localDeviceId = this.#accountSync?.deviceIdFor(address)
    const received = this.#getQuickSendReceived()
    const alreadyHere = []
    for (const entry of entries) {
      const item = toQuickSendItem(entry, localDeviceId)
      if (
        !item ||
        this.#quickSendDownloads.has(item.cid) ||
        !shouldAutoReceive(item, { received })
      ) {
        continue
      }
      if (this.#holds(item.cid)) {
        alreadyHere.push(item)
        continue
      }
      this.#quickSendDownloads.add(item.cid)
      this.downloadLink({
        link: buildMostLink(item.cid, item.fileName),
        background: true,
      })
        .then(() => this.#markQuickSendReceived([item]))
        .catch(err => {
          this.#log(
            'warn',
            `Quick send download of ${item.cid} failed: ${err.message}`
          )
        })
        .finally(() => {
          this.#quickSendDownloads.delete(item.cid)
          this.#quickSendRevision += 1
          this.#emitSnapshot()
        })
    }
    if (alreadyHere.length > 0) this.#markQuickSendReceived(alreadyHere)
  }

  getAccountSyncStatus(input = {}) {
    this.#ensureReady()
    const status = this.#accountSync.status(input.address)
    if (!status.registered) return status
    const address = String(input.address).toLowerCase()
    return {
      ...status,
      missingFiles: this.#keepAllCandidates(address).length,
    }
  }

  #getKeepAllSkipped() {
    if (!this.#keepAllSkipped) {
      this.#keepAllSkipped = new Set()
      try {
        const parsed = JSON.parse(
          fs.readFileSync(
            path.join(this.#storagePath, KEEP_ALL_SKIPPED_FILE),
            'utf8'
          )
        )
        if (Array.isArray(parsed)) {
          for (const cid of parsed) {
            if (typeof cid === 'string') this.#keepAllSkipped.add(cid)
          }
        }
      } catch {}
    }
    return this.#keepAllSkipped
  }

  #saveKeepAllSkipped() {
    try {
      atomicWrite(
        path.join(this.#storagePath, KEEP_ALL_SKIPPED_FILE),
        JSON.stringify([...this.#getKeepAllSkipped()])
      )
    } catch (err) {
      this.#log('warn', `Failed to save keep-all skip list: ${err.message}`)
    }
  }

  /** A file deleted here is not fetched again by "keep all". */
  #skipKeepAll(cid) {
    if (!this.#inAccountFileList(cid)) return
    this.#getKeepAllSkipped().add(cid)
    this.#saveKeepAllSkipped()
  }

  #inAccountFileList(cid) {
    return (this.#accountSync?.addresses() || []).some(address =>
      this.#accountSync
        .list(address, { kind: 'file' })
        .some(entry => entry.id === cid)
    )
  }

  /** Account files "keep all" would fetch: missing here, not deleted here. */
  #keepAllCandidates(address) {
    const skipped = this.#getKeepAllSkipped()
    // A shared folder's files are in the list themselves.
    return this.#syncedFiles(address).filter(
      file => file.kind !== 'collection' && !skipped.has(file.cid)
    )
  }

  // "Keep all my files on this device": download, by CID, every file in the
  // account's list this device does not hold; downloads seed as usual.
  #scheduleKeepAllFiles(delay = 0) {
    if (this.#keepAllFilesRun) {
      this.#keepAllFilesAgainDelay = Math.min(
        this.#keepAllFilesAgainDelay ?? delay,
        delay
      )
      return
    }
    clearTimeout(this.#keepAllFilesTimer)
    this.#keepAllFilesTimer = setTimeout(() => {
      this.#keepAllFilesTimer = null
      this.#keepAllFilesRun = this.#keepAllFiles().finally(() => {
        this.#keepAllFilesRun = null
        const againDelay = this.#keepAllFilesAgainDelay
        this.#keepAllFilesAgainDelay = null
        if (againDelay !== null) this.#scheduleKeepAllFiles(againDelay)
      })
    }, delay)
    this.#keepAllFilesTimer.unref?.()
  }

  async #keepAllFiles() {
    let missing = 0
    for (const address of this.#accountSync?.addresses() || []) {
      if (!this.#accountSync.keepsAllFiles(address)) continue
      for (const file of this.#keepAllCandidates(address)) {
        if (!this.#accountSync?.keepsAllFiles(address)) return
        // Deleted while the files before it were being downloaded.
        const entry = this.#accountSync.current(address, 'file', file.cid)
        if (!entry || entry.deleted || this.#getKeepAllSkipped().has(file.cid))
          continue
        try {
          await this.downloadLink({ link: file.shareLink, background: true })
        } catch (err) {
          missing += 1
          this.#log(
            'warn',
            `Keep-all download of ${file.cid} failed: ${err.message}`
          )
        }
      }
    }
    if (missing > 0 && this.#accountSync) {
      this.#scheduleKeepAllFiles(KEEP_ALL_FILES_RETRY_MS)
    }
  }

  #enqueueAccountSync(task) {
    const run = this.#accountSyncQueue.then(task)
    this.#accountSyncQueue = run.catch(err => {
      this.#log('warn', `Account sync failed: ${err.message}`)
    })
    return this.#accountSyncQueue
  }

  #scheduleAccountSyncReconcile() {
    if (!this.#accountSync?.hasAccounts() || this.#accountSyncTimer) return
    this.#accountSyncTimer = setTimeout(() => {
      this.#accountSyncTimer = null
      this.#enqueueAccountSync(async () => {
        for (const address of this.#accountSync?.addresses() || []) {
          await this.#reconcileAccountSync(address)
        }
      })
    }, ACCOUNT_SYNC_RECONCILE_DELAY)
    this.#accountSyncTimer.unref?.()
  }

  /** Same record shapes the desktop engine publishes for channel and file. */
  #accountSyncRecords(address) {
    const records = new Map()
    for (const channel of this.#chatEnabled ? this.#channels : []) {
      const settings = channel.accounts?.[address]
      if (!settings) continue
      records.set(`channel:${channel.channelKey}`, {
        channelId: channel.channelId,
        channelKey: channel.channelKey,
        type: channel.type,
        createdAt: channel.createdAt,
        remark: settings.remark || '',
        pinned: settings.pinned === true,
      })
    }
    for (const record of this.#holdings) {
      if (!ownsItem(record, address)) continue
      const holding = this.#holdingView(record, address)
      records.set(`file:${holding.cid}`, {
        cid: holding.cid,
        fileName: holding.fileName,
        size: Number(holding.size) || 0,
        source: holding.source || 'published',
        publishedAt: holding.createdAt,
        ...(typeof holding.starred === 'boolean'
          ? { starred: holding.starred }
          : {}),
        ...(holding.kind === 'collection'
          ? {
              kind: 'collection',
              fileCount: holding.fileCount,
              libraryVisible: false,
            }
          : {}),
      })
    }
    return records
  }

  #hashAccountSyncRecord(record) {
    return canonicalJson(record)
  }

  async #reconcileAccountSync(address) {
    if (!this.#accountSync?.has(address)) return
    this.#adoptAccountFiles(address)
    const records = this.#accountSyncRecords(address)
    const published = this.#accountSync.getPublished(address)
    const adopted = []
    let changed = false
    for (const [key, record] of records) {
      const hash = this.#hashAccountSyncRecord(record)
      if (published.get(key) === hash) continue
      const [kind, ...rest] = key.split(':')
      // Brought along by a guest: what the account already says about it
      // stays, except that a group or file it once removed comes back.
      const current =
        !published.has(key) &&
        this.#guestMergedAt(address, kind, rest.join(':'))
          ? this.#accountSync.current(address, kind, rest.join(':'))
          : undefined
      if (current && !current.deleted) {
        adopted.push(current)
        continue
      }
      // A first publish leaves out empty remark/pinned so a new device does
      // not overwrite the settings other devices already have (last writer
      // wins). Later changes, including clearing, are published as is.
      // What this phone does not track of a file stays as the account has it.
      const data = {
        ...(kind === 'file' ? this.#accountFile(address, record.cid) : null),
        ...record,
      }
      if (kind === 'channel' && !published.has(key)) {
        if (!data.remark) delete data.remark
        if (!data.pinned) delete data.pinned
      }
      await this.#accountSync.append(address, {
        kind,
        id: rest.join(':'),
        data,
        yielding: current === null,
      })
      published.set(key, hash)
      changed = true
    }
    for (const key of [...published.keys()]) {
      if (records.has(key)) continue
      const [kind, ...rest] = key.split(':')
      // Leaving a group is shared; no longer holding a file is not, the file
      // stays in the account's file list.
      if (kind === 'channel') {
        await this.#accountSync.append(address, {
          kind,
          id: rest.join(':'),
          deleted: true,
        })
      }
      published.delete(key)
      changed = true
    }
    if (changed) this.#accountSync.setPublished(address, published)
    if (adopted.length > 0) {
      await this.#applyAccountSyncChange({ address, changed: adopted }, true)
    }
  }

  /** What the account's file list says about a file; null when it has none. */
  #accountFile(address, cid) {
    if (!this.#accountSync?.has(address)) return null
    const entry = this.#accountSync.current(address, 'file', cid)
    return entry && !entry.deleted ? entry.data || {} : null
  }

  /** The name this phone gives a file the account lists as `fileName`. */
  #heldFileName(fileName, source) {
    const name = sanitizeLibraryName(fileName)
    return source === 'downloaded'
      ? storeReceivedFileName(name, this.#distribution)
      : name
  }

  /**
   * A file just added here that the account lists already: take over its star.
   * Under the same name there is nothing to publish, and doing so would undo
   * a move made on another device meanwhile.
   */
  #matchAccountFile(holding) {
    const address = this.#currentAccount()
    const data = this.#accountFile(address, holding.cid)
    const settings = holding.accounts?.[address]
    if (!data || !settings) return
    if (typeof data.starred === 'boolean') settings.starred ??= data.starred
    if (
      settings.fileName !==
        this.#heldFileName(data.fileName, settings.source) ||
      Boolean(settings.starred) !== Boolean(data.starred)
    ) {
      return
    }
    const key = `file:${holding.cid}`
    const record = this.#accountSyncRecords(address).get(key)
    const published = this.#accountSync.getPublished(address)
    published.set(key, this.#hashAccountSyncRecord(record))
    this.#accountSync.setPublished(address, published)
  }

  #hasUnpublishedFileChange(address, holding) {
    const key = `file:${holding.cid}`
    const record = this.#accountSyncRecords(address).get(key)
    return (
      this.#accountSync.getPublished(address).get(key) !==
      this.#hashAccountSyncRecord(record)
    )
  }

  /** Takes over the path and star the account gives a held file. */
  #adoptAccountFile(holding, address, data) {
    const settings = holding.accounts?.[address]
    if (!settings || !data) return false
    const before = canonicalJson(settings)
    if (data.fileName) {
      settings.fileName = this.#heldFileName(data.fileName, settings.source)
    }
    if (typeof data.starred === 'boolean') settings.starred = data.starred
    return canonicalJson(settings) !== before
  }

  /**
   * Older versions did not follow renames made on other devices. Where this
   * phone has no change of its own waiting, the account's list is right.
   */
  #adoptAccountFiles(address) {
    const records = this.#accountSyncRecords(address)
    const published = this.#accountSync.getPublished(address)
    const localDevice = this.#accountSync.deviceIdFor(address)
    const adopted = []
    for (const holding of this.#holdings) {
      const key = `file:${holding.cid}`
      const record = records.get(key)
      if (
        !record ||
        published.get(key) !== this.#hashAccountSyncRecord(record)
      ) {
        continue
      }
      const entry = this.#accountSync.current(address, 'file', holding.cid)
      if (!entry || entry.deleted || entry.deviceId === localDevice) continue
      if (this.#adoptAccountFile(holding, address, entry.data)) {
        adopted.push(key)
      }
    }
    if (adopted.length === 0) return
    const current = this.#accountSyncRecords(address)
    for (const key of adopted) {
      published.set(key, this.#hashAccountSyncRecord(current.get(key)))
    }
    this.#accountSync.setPublished(address, published)
    this.#saveHoldings()
    this.#emitSnapshot()
  }

  /** When a guest brought this group or file along; 0 when none did. */
  #guestMergedAt(address, kind, id) {
    const item =
      kind === 'channel'
        ? this.#channels.find(channel => channel.channelKey === id)
        : this.#holdings.find(holding => holding.cid === id)
    return item?.accounts?.[address]?.mergedAt || 0
  }

  async #applyAccountSyncChange({ address, changed }, includeOwn = false) {
    // Signed out, or another account signed in, before this ran.
    if (this.#currentAccount() !== address) return
    const localDevice = this.#accountSync?.deviceIdFor(address)
    const latest = new Map()
    for (const entry of changed) {
      if (!includeOwn && entry.deviceId === localDevice) continue
      latest.set(`${entry.kind}:${entry.id}`, entry)
    }
    const sends = [...latest.values()].filter(
      entry => entry.kind === QUICK_SEND_KIND
    )
    if (sends.length > 0) {
      this.#quickSendRevision += 1
      this.#autoReceiveQuickSend(address, sends)
      this.#emitSnapshot()
    }
    const applied = []
    const rejoined = []
    for (const [key, entry] of latest) {
      if (
        entry.deleted &&
        entry.updatedAt <= this.#guestMergedAt(address, entry.kind, entry.id)
      ) {
        // Removed from the account before a guest brought it back.
        rejoined.push(key)
        continue
      }
      if (entry.kind === 'channel') {
        // A product without chat neither joins nor leaves the account's groups.
        if (!this.#chatEnabled) continue
        const existing = this.#channels.find(
          channel => channel.channelKey === entry.id
        )
        if (entry.deleted) {
          if (ownsItem(existing, address)) {
            await this.leaveChannel({ name: entry.id })
          }
        } else {
          const data = entry.data || {}
          const resolved = resolveChannelHandle(data.channelId)
          if (!resolved || resolved.channelKey !== entry.id) continue
          if (!ownsItem(existing, address)) {
            await this.createChannel({ name: data.channelId, type: data.type })
          }
          const settings = claimItem(this.#resolveChannel(entry.id), address)
          if (Object.prototype.hasOwnProperty.call(data, 'remark')) {
            settings.remark = normalizeChannelRemark(data.remark)
          }
          if (Object.prototype.hasOwnProperty.call(data, 'pinned')) {
            settings.pinned = data.pinned === true
          }
          this.#saveChannels()
        }
      } else if (entry.kind === 'file') {
        // Already here for another account of this phone: use that copy.
        const holding = this.#holdings.find(item => item.cid === entry.id)
        if (holding && !entry.deleted) {
          const settings = holding.accounts?.[address]
          // Renamed or starred here a moment ago: that is published next.
          if (
            settings &&
            !settings.mergedAt &&
            this.#hasUnpublishedFileChange(address, holding)
          ) {
            continue
          }
          this.#claimHolding(holding, entry.data || {})
          this.#adoptAccountFile(holding, address, entry.data)
          this.#saveHoldings()
        }
      } else {
        continue
      }
      applied.push(key)
    }
    if (applied.length === 0 && rejoined.length === 0) return
    // Record what is now local so it is not published back as this device's.
    const published = this.#accountSync.getPublished(address)
    const records = this.#accountSyncRecords(address)
    for (const key of applied) {
      const record = records.get(key)
      if (record) published.set(key, this.#hashAccountSyncRecord(record))
    }
    for (const key of rejoined) published.delete(key)
    this.#accountSync.setPublished(address, published)
    if (rejoined.length > 0) this.#scheduleAccountSyncReconcile()
    this.#emitSnapshot()
    if (applied.some(key => key.startsWith('file:'))) {
      this.#scheduleKeepAllFiles()
    }
  }

  /** Files in the account's list that this device does not hold. */
  #syncedFiles(address) {
    if (!address || !this.#accountSync?.has(address)) return []
    const held = new Set(this.#visibleHoldings().map(holding => holding.cid))
    return this.#accountSync
      .list(address, { kind: 'file' })
      .filter(entry => !held.has(entry.id))
      .map(entry => {
        const data = entry.data || {}
        const fileName = sanitizeLibraryName(data.fileName || entry.id)
        return {
          cid: entry.id,
          fileName,
          size: Number(entry.data?.size) || 0,
          status: 'paused',
          topicJoined: false,
          peerCount: 0,
          source:
            entry.data?.source === 'published' ? 'published' : 'downloaded',
          shareLink: buildMostLink(entry.id, fileName),
          localAvailable: false,
          accountOnly: true,
          starred: data.starred === true,
          ...(data.kind === 'collection'
            ? { kind: 'collection', fileCount: Number(data.fileCount) || 0 }
            : {}),
          ...(data.libraryVisible === false ? { folderShare: true } : {}),
        }
      })
  }

  #nodeId() {
    try {
      return b4a.toString(this.#swarm.keyPair.publicKey, 'hex')
    } catch {
      return 'android'
    }
  }

  #trackConnectionPath(conn, label) {
    logConnectionPath(conn, label, line =>
      this.#log('info', line.replace('[MostBox] ', ''))
    )
    conn.on('most-path', () => this.#emitNetworkStatus())
  }

  // Counts by path (docs/connection-path-design.md).
  #connectionPaths() {
    return countConnectionPaths([
      ...(this.#swarm?.connections || []),
      ...(this.#chatSwarm?.connections || []),
    ])
  }

  #peerCount() {
    return (
      (this.#swarm?.connections?.size || 0) +
      (this.#chatSwarm?.connections?.size || 0)
    )
  }

  #networkOnline() {
    return this.#peerCount() > 0 || isDhtOnline(this.#swarm?.dht)
  }

  #emitNetworkStatus() {
    this.#lastNetworkOnline = this.#networkOnline()
    this.#node.peerCount = this.#peerCount()
    this.#send('network.status', {
      peerCount: this.#node.peerCount,
      snapshot: this.getSnapshot(),
    })
    this.#emitSnapshot()
  }

  #log(level, message) {
    this.#logs = [
      {
        id: createId('log'),
        time: nowIso(),
        level,
        message,
      },
      ...this.#logs,
    ].slice(0, 50)
    this.#emitSnapshot()
  }

  #emitSnapshot() {
    this.#node.peerCount = this.#peerCount()
    this.#send('snapshot', this.getSnapshot())
  }
}
