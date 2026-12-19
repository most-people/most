// Device pairing, most-pair/1 (docs/protocol/v2/connection.md §4): two
// devices pair once with a one-time 6-digit code and from then on find each
// other by their file swarm public keys. Paired devices exchange only fixed
// frames: ping/pong, file offers (a most:// link and its size) and unpair.
// There is no free text. Shared by the desktop engine and the mobile core, so
// this file imports only node: builtins and relative paths; the caller passes
// Protomux, compact-encoding, b4a, the file swarm and how to keep the list.
import { randomBytes as nodeRandomBytes } from 'node:crypto'
import { H, MAC } from './protocolV2.js'
import { freshLookup } from './topicRefresh.js'

export const PAIR_PROTOCOL = 'most-pair/1'
export const PAIR_FRAME_VERSION = 1
export const PAIR_CODE_PATTERN = /^\d{6}$/
/** How long a host's code stays usable (§5.1). */
export const PAIR_CODE_TTL_MS = 10 * 60 * 1000
/** How long the joining side looks for the host (§5.1). */
export const PAIR_JOIN_TIMEOUT_MS = 90 * 1000
export const PAIR_LOOKUP_INTERVAL_MS = 5000
export const PAIR_PING_TIMEOUT_MS = 10 * 1000
/** Frames above this size close the channel (§5.2). */
export const PAIR_MAX_FRAME_BYTES = 4096
/** Wrong pair-request proofs one channel may send before it is closed. */
export const PAIR_MAX_INVALID_REQUESTS = 3
const MAX_OFFERS = 100
const STATE_VERSION = 1
const KEY_REGEX = /^[0-9a-f]{64}$/
const NONCE_REGEX = /^[0-9a-f]{32}$/
const TERMINAL = new Set(['success', 'expired', 'failed', 'cancelled'])

const utf8Encoder = new TextEncoder()

export class PairingError extends Error {
  constructor(message, code = 'VALIDATION_ERROR') {
    super(message)
    this.name = code === 'VALIDATION_ERROR' ? 'ValidationError' : 'PairingError'
    this.code = code
  }
}

function toHex(bytes) {
  let hex = ''
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0')
  return hex
}

function fromHex(hex) {
  const bytes = new Uint8Array(hex.length / 2)
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  }
  return bytes
}

function equalBytes(a, b) {
  if (!a || !b || a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i]
  return diff === 0
}

export function validatePairCode(code) {
  if (typeof code !== 'string' || !PAIR_CODE_PATTERN.test(code)) {
    throw new PairingError('Pairing code must be exactly six digits')
  }
  return code
}

/** Same draw as the P2P Ping code (§4.1): uniform over 000000–999999. */
export function generatePairCode(randomBytes = nodeRandomBytes) {
  const range = 0x100000000
  const limit = range - (range % 1000000)
  let value
  do {
    const bytes = randomBytes(4)
    value =
      ((bytes[0] << 24) >>> 0) + (bytes[1] << 16) + (bytes[2] << 8) + bytes[3]
  } while (value >= limit)
  return String(value % 1000000).padStart(6, '0')
}

const field = value => `${value}\0`

export function derivePairTopic(code) {
  return H('pair/topic', field(validatePairCode(code)))
}

export function derivePairKey(code) {
  return H('pair/key', field(validatePairCode(code)))
}

/** proof = MAC(key, "pair/proof", type ‖ 0x00 ‖ senderKey ‖ receiverKey) */
export function pairProof(key, type, senderPublicKey, receiverPublicKey) {
  return toHex(
    MAC(key, 'pair/proof', field(type), senderPublicKey, receiverPublicKey)
  )
}

/** JSON with a fixed key order; the receiver does not rely on it. */
export function encodePairFrame(frame) {
  const ordered = { type: frame.type, version: PAIR_FRAME_VERSION }
  for (const key of ['proof', 'nonce', 'id', 'link', 'size']) {
    if (frame[key] !== undefined) ordered[key] = frame[key]
  }
  return JSON.stringify(ordered)
}

function isTerminal(status) {
  return TERMINAL.has(status)
}

/** Whether the swarm found this peer on `topic` (PeerInfo.topics). */
function foundOnTopic(info, topic) {
  const topics = info?.topics
  if (!Array.isArray(topics)) return false
  const wanted = toHex(topic)
  return topics.some(found => toHex(found) === wanted)
}

export class DevicePairing {
  #swarm
  #Protomux
  #c
  #b4a
  #randomBytes
  #now
  #load
  #save
  #parseLink
  #onUpdate
  #onLoadError
  #codeTtlMs
  #joinTimeoutMs
  #lookupIntervalMs
  #devices = new Map()
  #peers = new Map()
  #channels = new Set()
  #offers = []
  #session = null
  #pings = new Map()
  #destroyed = false

  constructor(options) {
    this.#swarm = options.swarm
    this.#Protomux = options.Protomux
    this.#c = options.c
    this.#b4a = options.b4a
    this.#randomBytes = options.randomBytes || nodeRandomBytes
    this.#now = options.now || Date.now
    this.#load = options.load || (() => null)
    this.#save = options.save || (() => {})
    this.#parseLink = options.parseLink
    this.#onUpdate = options.onUpdate || (() => {})
    this.#onLoadError = options.onLoadError || (() => {})
    this.#codeTtlMs = options.codeTtlMs || PAIR_CODE_TTL_MS
    this.#joinTimeoutMs = options.joinTimeoutMs || PAIR_JOIN_TIMEOUT_MS
    this.#lookupIntervalMs = options.lookupIntervalMs || PAIR_LOOKUP_INTERVAL_MS
  }

  /** Loads the paired list and dials every paired device. */
  start() {
    let state = null
    try {
      state = this.#load()
    } catch (err) {
      // An unreadable list must not stop the node; start unpaired.
      this.#onLoadError(err)
    }
    const devices = Array.isArray(state?.devices) ? state.devices : []
    for (const device of devices) {
      const publicKey = String(device?.publicKey || '').toLowerCase()
      if (!KEY_REGEX.test(publicKey)) continue
      this.#devices.set(publicKey, {
        publicKey,
        pairedAt: Number(device.pairedAt) || 0,
      })
      this.#dial(publicKey)
    }
  }

  /**
   * Opens the most-pair/1 channel on a file swarm connection. `info` is the
   * swarm's PeerInfo: join sends its proof only to peers it found on the pair
   * topic, because any peer that sees the proof can brute-force the code.
   */
  attach(stream, info = null) {
    if (this.#destroyed) return
    const noise = stream.noiseStream || stream
    const mux = this.#Protomux.from(noise)
    const remoteHex = () =>
      noise.remotePublicKey ? toHex(noise.remotePublicKey) : ''
    const handle = {
      noise,
      info,
      requested: false,
      invalidRequests: 0,
      remoteHex,
      send: null,
      channel: null,
    }
    // A peer already connected is found on the pair topic later.
    const onTopic = () => this.#maybeRequest(handle)
    const channel = mux.createChannel({
      protocol: PAIR_PROTOCOL,
      onopen: () => {
        this.#channels.add(handle)
        const key = remoteHex()
        if (this.#devices.has(key)) {
          this.#peers.set(key, handle)
          this.#emit()
        }
        info?.on?.('topic', onTopic)
        this.#maybeRequest(handle)
      },
      onclose: () => {
        info?.off?.('topic', onTopic)
        this.#channels.delete(handle)
        const key = remoteHex()
        if (this.#peers.get(key) === handle) {
          this.#peers.delete(key)
          this.#emit()
        }
      },
    })
    if (!channel) return
    const message = channel.addMessage({
      encoding: this.#c.string,
      onmessage: text => this.#onFrame(handle, text),
    })
    handle.channel = channel
    handle.send = frame => {
      if (!channel.closed) message.send(encodePairFrame(frame))
    }
    channel.open()
  }

  startSession(input = {}) {
    if (this.#destroyed)
      throw new PairingError('Pairing has stopped', 'STOPPED')
    const role = input.role
    if (role !== 'host' && role !== 'join') {
      throw new PairingError('Pairing role must be host or join')
    }
    const code =
      role === 'host'
        ? generatePairCode(this.#randomBytes)
        : validatePairCode(input.code)
    this.#endSession('cancelled')
    const ttl = role === 'host' ? this.#codeTtlMs : this.#joinTimeoutMs
    const session = {
      record: {
        id: toHex(this.#randomBytes(16)),
        role,
        code,
        status: 'waiting',
        expiresAt: new Date(this.#now() + ttl).toISOString(),
        remotePublicKey: null,
        errorCode: null,
      },
      key: derivePairKey(code),
      topic: derivePairTopic(code),
      discovery: null,
      timer: null,
      lookupTimer: null,
    }
    this.#session = session
    session.discovery = this.#swarm.join(this.#b4a.from(session.topic), {
      server: true,
      client: true,
    })
    session.lookupTimer = setInterval(
      () => freshLookup(session.discovery),
      this.#lookupIntervalMs
    )
    session.timer = setTimeout(
      () =>
        this.#endSession(
          role === 'host' ? 'expired' : 'failed',
          role === 'host' ? 'EXPIRED' : 'PEER_NOT_FOUND'
        ),
      ttl
    )
    // A connection to the host may already be open.
    for (const handle of this.#channels) this.#maybeRequest(handle)
    this.#emit()
    return { ...session.record }
  }

  cancelSession() {
    this.#endSession('cancelled')
    return this.#session ? { ...this.#session.record } : null
  }

  getState() {
    const localKey = this.#swarm?.keyPair?.publicKey
    return {
      localPublicKey: localKey ? toHex(localKey) : '',
      session: this.#session ? { ...this.#session.record } : null,
      devices: [...this.#devices.values()]
        .map(device => ({
          ...device,
          online: this.#peers.has(device.publicKey),
        }))
        .sort((a, b) => a.pairedAt - b.pairedAt),
      offers: this.#offers.map(offer => ({ ...offer })),
    }
  }

  unpair(publicKeyInput) {
    const publicKey = this.#requireDevice(publicKeyInput)
    this.#peers.get(publicKey)?.send({ type: 'unpair' })
    this.#removeDevice(publicKey)
  }

  /** Round-trip time in ms of a fixed ping to a paired, online device. */
  ping(publicKeyInput) {
    const handle = this.#requireOnline(publicKeyInput)
    const nonce = toHex(this.#randomBytes(16))
    const startedAt = this.#now()
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pings.delete(nonce)
        reject(new PairingError('The device did not answer', 'PING_TIMEOUT'))
      }, PAIR_PING_TIMEOUT_MS)
      this.#pings.set(nonce, {
        publicKey: handle.remoteHex(),
        resolve: () => {
          clearTimeout(timer)
          resolve(Math.max(0, this.#now() - startedAt))
        },
      })
      handle.send({ type: 'pair-ping', nonce })
    })
  }

  /** Offers a published file to a paired, online device. */
  sendOffer(publicKeyInput, input = {}) {
    const handle = this.#requireOnline(publicKeyInput)
    const link = String(input.link || '').trim()
    const parsed = this.#readLink(link)
    if (!parsed) throw new PairingError('Invalid most:// link')
    const size = Number(input.size)
    if (!Number.isSafeInteger(size) || size < 0) {
      throw new PairingError('File size must be a non-negative integer')
    }
    const id = toHex(this.#randomBytes(16))
    handle.send({ type: 'file-offer', id, link, size })
    return { id }
  }

  /** Removes a received offer once it is accepted or declined. */
  dismissOffer(id) {
    const before = this.#offers.length
    this.#offers = this.#offers.filter(offer => offer.id !== id)
    if (this.#offers.length !== before) this.#emit()
  }

  destroy() {
    this.#destroyed = true
    this.#endSession('cancelled', null, false)
    for (const pending of this.#pings.values()) pending.resolve = () => {}
    this.#pings.clear()
    for (const handle of this.#channels) handle.channel?.close()
    this.#channels.clear()
    this.#peers.clear()
  }

  #maybeRequest(handle) {
    const session = this.#session
    if (
      !session ||
      session.record.role !== 'join' ||
      isTerminal(session.record.status) ||
      handle.requested ||
      !handle.noise.publicKey ||
      !handle.noise.remotePublicKey ||
      !foundOnTopic(handle.info, session.topic)
    ) {
      return
    }
    handle.requested = true
    handle.send({
      type: 'pair-request',
      proof: pairProof(
        session.key,
        'pair-request',
        handle.noise.publicKey,
        handle.noise.remotePublicKey
      ),
    })
  }

  #onFrame(handle, text) {
    if (
      typeof text !== 'string' ||
      utf8Encoder.encode(text).length > PAIR_MAX_FRAME_BYTES
    ) {
      handle.channel?.close()
      return
    }
    let frame
    try {
      frame = JSON.parse(text)
    } catch {
      handle.channel?.close()
      return
    }
    if (!frame || typeof frame !== 'object' || Array.isArray(frame)) return
    if (frame.version !== PAIR_FRAME_VERSION) return
    const remote = handle.remoteHex()

    if (frame.type === 'pair-request') return this.#onRequest(handle, frame)
    if (frame.type === 'pair-accept') return this.#onAccept(handle, frame)
    // Everything else is only taken from a paired device.
    if (!this.#devices.has(remote)) return

    if (frame.type === 'pair-ping' && NONCE_REGEX.test(frame.nonce)) {
      handle.send({ type: 'pair-pong', nonce: frame.nonce })
    } else if (frame.type === 'pair-pong' && NONCE_REGEX.test(frame.nonce)) {
      const pending = this.#pings.get(frame.nonce)
      if (pending && pending.publicKey === remote) {
        this.#pings.delete(frame.nonce)
        pending.resolve()
      }
    } else if (frame.type === 'file-offer') {
      this.#onOffer(remote, frame)
    } else if (frame.type === 'unpair') {
      this.#removeDevice(remote)
    }
  }

  #onRequest(handle, frame) {
    const session = this.#session
    if (
      !session ||
      session.record.role !== 'host' ||
      isTerminal(session.record.status) ||
      typeof frame.proof !== 'string'
    ) {
      return
    }
    const expected = pairProof(
      session.key,
      'pair-request',
      handle.noise.remotePublicKey,
      handle.noise.publicKey
    )
    if (
      !equalBytes(utf8Encoder.encode(frame.proof), utf8Encoder.encode(expected))
    ) {
      handle.invalidRequests += 1
      if (handle.invalidRequests >= PAIR_MAX_INVALID_REQUESTS) {
        handle.channel?.close()
      }
      return
    }
    // One code pairs one device: the first valid request wins.
    handle.send({
      type: 'pair-accept',
      proof: pairProof(
        session.key,
        'pair-accept',
        handle.noise.publicKey,
        handle.noise.remotePublicKey
      ),
    })
    this.#completeSession(handle)
  }

  #onAccept(handle, frame) {
    const session = this.#session
    if (
      !session ||
      session.record.role !== 'join' ||
      isTerminal(session.record.status) ||
      !handle.requested ||
      typeof frame.proof !== 'string'
    ) {
      return
    }
    const expected = pairProof(
      session.key,
      'pair-accept',
      handle.noise.remotePublicKey,
      handle.noise.publicKey
    )
    if (
      !equalBytes(utf8Encoder.encode(frame.proof), utf8Encoder.encode(expected))
    ) {
      return
    }
    this.#completeSession(handle)
  }

  #completeSession(handle) {
    const publicKey = handle.remoteHex()
    if (!this.#devices.has(publicKey)) {
      this.#devices.set(publicKey, { publicKey, pairedAt: this.#now() })
      this.#persist()
    }
    this.#peers.set(publicKey, handle)
    this.#dial(publicKey)
    this.#session.record.remotePublicKey = publicKey
    this.#endSession('success')
  }

  #onOffer(remote, frame) {
    if (typeof frame.id !== 'string' || !NONCE_REGEX.test(frame.id)) return
    if (typeof frame.link !== 'string') return
    const size = frame.size
    if (!Number.isSafeInteger(size) || size < 0) return
    const parsed = this.#readLink(frame.link)
    if (!parsed) return
    if (this.#offers.some(offer => offer.id === frame.id)) return
    this.#offers.push({
      id: frame.id,
      from: remote,
      link: frame.link,
      cid: parsed.cid,
      fileName: parsed.fileName,
      size,
      receivedAt: this.#now(),
    })
    if (this.#offers.length > MAX_OFFERS) this.#offers.shift()
    this.#emit()
  }

  #endSession(status, errorCode = null, emit = true) {
    const session = this.#session
    if (!session || isTerminal(session.record.status)) return
    clearTimeout(session.timer)
    clearInterval(session.lookupTimer)
    session.record.status = status
    session.record.errorCode = errorCode
    Promise.resolve(this.#swarm.leave?.(this.#b4a.from(session.topic))).catch(
      () => {}
    )
    if (emit) this.#emit()
  }

  #removeDevice(publicKey) {
    if (!this.#devices.delete(publicKey)) return
    this.#peers.delete(publicKey)
    this.#offers = this.#offers.filter(offer => offer.from !== publicKey)
    try {
      this.#swarm.leavePeer?.(this.#b4a.from(fromHex(publicKey)))
    } catch {}
    this.#persist()
    this.#emit()
  }

  /** { cid, fileName } of a most:// link (§5.3), or null. */
  #readLink(link) {
    if (typeof link !== 'string' || !link.startsWith('most://')) return null
    if (utf8Encoder.encode(link).length > PAIR_MAX_FRAME_BYTES) return null
    const parsed = this.#parseLink(link)
    return parsed?.cid ? parsed : null
  }

  #dial(publicKey) {
    try {
      this.#swarm.joinPeer?.(this.#b4a.from(fromHex(publicKey)))
    } catch {}
  }

  #requireDevice(input) {
    const publicKey = String(input || '').toLowerCase()
    if (!this.#devices.has(publicKey)) {
      throw new PairingError('Device is not paired', 'NOT_FOUND')
    }
    return publicKey
  }

  #requireOnline(input) {
    const publicKey = this.#requireDevice(input)
    const handle = this.#peers.get(publicKey)
    if (!handle) throw new PairingError('Device is offline', 'PEER_OFFLINE')
    return handle
  }

  #persist() {
    try {
      this.#save({
        version: STATE_VERSION,
        devices: [...this.#devices.values()],
      })
    } catch {}
  }

  #emit() {
    if (!this.#destroyed) this.#onUpdate(this.getState())
  }
}
