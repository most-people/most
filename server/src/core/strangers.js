// Random stranger chat, most-strangers/1 (docs/protocol/v2/strangers.md):
// two people meet in one public lobby topic, are paired at random and talk
// in plain text until either side leaves. Every lobby visit uses a new swarm
// with a random key pair, and messages live in memory only. Shared code, so
// this file imports only node: builtins and relative paths; the caller passes
// a factory for the swarm, Protomux, compact-encoding and b4a.
import { randomBytes as nodeRandomBytes } from 'node:crypto'
import { H } from './protocolV2.js'
import { freshLookup } from './topicRefresh.js'

export const STRANGERS_PROTOCOL = 'most-strangers/1'
export const STRANGERS_FRAME_VERSION = 1
/** Frames above this size close the connection (§4). */
export const STRANGERS_MAX_FRAME_BYTES = 4096
/** Unicode code points in one message (§4.3). */
export const STRANGERS_MAX_TEXT_LENGTH = 1000
export const STRANGERS_PROPOSE_TIMEOUT_MS = 5000
export const STRANGERS_PROPOSE_JITTER_MS = 1000
/** Wait before proposing again once every lobby peer has said no (§4.2). */
export const STRANGERS_RETRY_MS = 2000
export const STRANGERS_LOOKUP_INTERVAL_MS = 5000
export const STRANGERS_RATE_WINDOW_MS = 10 * 1000
export const STRANGERS_RATE_MAX_FRAMES = 30
/** Messages kept for the page; older ones are dropped from memory. */
export const STRANGERS_MAX_KEPT_MESSAGES = 500
/** Time for a bye to leave before the swarm is destroyed. */
const BYE_GRACE_MS = 250
const NONCE_REGEX = /^[0-9a-f]{32}$/

const utf8Encoder = new TextEncoder()

export class StrangersError extends Error {
  constructor(message, code = 'VALIDATION_ERROR') {
    super(message)
    this.name =
      code === 'VALIDATION_ERROR' ? 'ValidationError' : 'StrangersError'
    this.code = code
  }
}

function toHex(bytes) {
  let hex = ''
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0')
  return hex
}

/** lobbyTopic = H("strangers/lobby") (§3). */
export function deriveLobbyTopic() {
  return H('strangers/lobby')
}

/** JSON with a fixed key order; the receiver does not rely on it. */
export function encodeStrangersFrame(frame) {
  const ordered = { type: frame.type, version: STRANGERS_FRAME_VERSION }
  for (const key of ['nonce', 'seq', 'text']) {
    if (frame[key] !== undefined) ordered[key] = frame[key]
  }
  return JSON.stringify(ordered)
}

/** The trimmed text, or null when it is empty or too long (§4.3). */
export function normalizeStrangerText(text) {
  if (typeof text !== 'string') return null
  const trimmed = text.trim()
  if (!trimmed) return null
  if ([...trimmed].length > STRANGERS_MAX_TEXT_LENGTH) return null
  return trimmed
}

/**
 * One person's stranger chat. Status: idle (not in the lobby), searching
 * (in the lobby, possibly proposing), matched, ended (the stranger left).
 */
export class StrangersChat {
  #createSwarm
  #Protomux
  #c
  #b4a
  #randomBytes
  #random
  #now
  #onUpdate
  #log
  #timing
  #status = 'idle'
  #endReason = null
  #messages = []
  #run = null
  #destroyed = false

  constructor(options) {
    this.#createSwarm = options.createSwarm
    this.#Protomux = options.Protomux
    this.#c = options.c
    this.#b4a = options.b4a
    this.#randomBytes = options.randomBytes || nodeRandomBytes
    this.#random = options.random || Math.random
    this.#now = options.now || Date.now
    this.#onUpdate = options.onUpdate || (() => {})
    this.#log = options.log || (() => {})
    this.#timing = {
      proposeTimeoutMs:
        options.proposeTimeoutMs ?? STRANGERS_PROPOSE_TIMEOUT_MS,
      jitterMs: options.jitterMs ?? STRANGERS_PROPOSE_JITTER_MS,
      retryMs: options.retryMs ?? STRANGERS_RETRY_MS,
      lookupIntervalMs:
        options.lookupIntervalMs ?? STRANGERS_LOOKUP_INTERVAL_MS,
    }
  }

  getState() {
    const run = this.#run
    return {
      status: this.#status,
      endReason: this.#endReason,
      lobbyPeers: run && this.#status === 'searching' ? run.handles.size : 0,
      messages: this.#messages.map(message => ({ ...message })),
    }
  }

  /** Enters the lobby with a new key pair; a no-op while searching or matched. */
  start() {
    this.#ensureAlive()
    if (this.#status === 'searching' || this.#status === 'matched') {
      return this.getState()
    }
    this.#messages = []
    this.#endReason = null
    this.#status = 'searching'
    this.#openRun()
    this.#emit()
    return this.getState()
  }

  /** Ends the current chat (or search) and looks for a new stranger. */
  next() {
    this.#ensureAlive()
    this.#closeRun(true)
    this.#status = 'idle'
    return this.start()
  }

  /** Ends everything and forgets the messages. */
  leave() {
    if (this.#destroyed) return this.getState()
    this.#closeRun(true)
    this.#status = 'idle'
    this.#endReason = null
    this.#messages = []
    this.#emit()
    return this.getState()
  }

  send(input) {
    this.#ensureAlive()
    const run = this.#run
    if (this.#status !== 'matched' || !run?.session) {
      throw new StrangersError('No stranger to talk to', 'NOT_MATCHED')
    }
    const text = normalizeStrangerText(input)
    if (!text) {
      throw new StrangersError(
        `Message must be 1–${STRANGERS_MAX_TEXT_LENGTH} characters`
      )
    }
    const seq = run.sentSeq + 1
    // Escaped characters can push a short text over the frame limit, which
    // would make the stranger close the connection (§4.3).
    const encoded = encodeStrangersFrame({ type: 'msg', seq, text })
    if (utf8Encoder.encode(encoded).length > STRANGERS_MAX_FRAME_BYTES) {
      throw new StrangersError('Message is too large to send')
    }
    run.sentSeq = seq
    run.session.send({ type: 'msg', seq, text })
    this.#keep({ from: 'me', seq, text, at: this.#now() })
    this.#emit()
    return { seq }
  }

  destroy() {
    if (this.#destroyed) return
    this.#closeRun(true)
    this.#destroyed = true
    this.#status = 'idle'
    this.#messages = []
  }

  #ensureAlive() {
    if (this.#destroyed) {
      throw new StrangersError('Stranger chat has stopped', 'STOPPED')
    }
  }

  #openRun() {
    const swarm = this.#createSwarm()
    const topic = this.#b4a.from(deriveLobbyTopic())
    const run = {
      swarm,
      topic,
      discovery: null,
      lookupTimer: null,
      proposeTimer: null,
      handles: new Set(),
      declined: new Set(),
      state: 'idle',
      pending: null,
      session: null,
      sentSeq: 0,
      seenSeq: 0,
      closed: false,
    }
    this.#run = run
    swarm.on?.('connection', conn => {
      conn.on?.('error', () => {})
      if (run.closed || run.state === 'matched') {
        conn.destroy?.()
        return
      }
      this.#attach(run, conn)
    })
    swarm.on?.('error', () => {})
    run.discovery = swarm.join(topic, { server: true, client: true })
    run.lookupTimer = setInterval(
      () => freshLookup(run.discovery),
      this.#timing.lookupIntervalMs
    )
  }

  /** Stops the run; sends bye first when a chat is open and asked to. */
  #closeRun(sayBye) {
    const run = this.#run
    if (!run || run.closed) return
    run.closed = true
    this.#run = null
    this.#clearTimers(run)
    if (sayBye && run.session) run.session.send({ type: 'bye' })
    const swarm = run.swarm
    const destroy = () =>
      Promise.resolve()
        .then(() => swarm.destroy())
        .catch(() => {})
    if (sayBye && run.session) setTimeout(destroy, BYE_GRACE_MS)
    else destroy()
  }

  #clearTimers(run) {
    clearInterval(run.lookupTimer)
    clearTimeout(run.proposeTimer)
    clearTimeout(run.pending?.timer)
    run.lookupTimer = null
    run.proposeTimer = null
  }

  #attach(run, conn) {
    const noise = conn.noiseStream || conn
    const mux = this.#Protomux.from(noise)
    const handle = {
      noise,
      conn,
      channel: null,
      send: () => {},
      frames: [],
    }
    const channel = mux.createChannel({
      protocol: STRANGERS_PROTOCOL,
      onopen: () => {
        if (run.closed) return
        run.handles.add(handle)
        this.#scheduleProposal(run)
        if (this.#status === 'searching') this.#emit()
      },
      onclose: () => this.#onHandleClosed(run, handle),
    })
    if (!channel) return
    const message = channel.addMessage({
      encoding: this.#c.string,
      onmessage: text => this.#onFrame(run, handle, text),
    })
    handle.channel = channel
    handle.send = frame => {
      if (!channel.closed) message.send(encodeStrangersFrame(frame))
    }
    conn.once?.('close', () => channel.close())
    channel.open()
  }

  #drop(handle) {
    handle.channel?.close()
    try {
      handle.conn.destroy?.()
    } catch {}
  }

  #onHandleClosed(run, handle) {
    if (!run.handles.delete(handle)) return
    run.declined.delete(handle)
    if (run.closed) return
    if (run.session === handle) {
      this.#end(run, 'disconnected')
      return
    }
    if (run.pending?.handle === handle) {
      clearTimeout(run.pending.timer)
      run.pending = null
      run.state = 'idle'
      this.#scheduleProposal(run)
    }
    if (this.#status === 'searching') this.#emit()
  }

  #scheduleProposal(run, delay = null) {
    if (run.closed || run.state !== 'idle' || run.proposeTimer) return
    const wait = delay ?? Math.floor(this.#random() * this.#timing.jitterMs)
    run.proposeTimer = setTimeout(() => {
      run.proposeTimer = null
      this.#propose(run)
    }, wait)
  }

  #propose(run) {
    if (run.closed || run.state !== 'idle') return
    const candidates = [...run.handles].filter(h => !run.declined.has(h))
    if (candidates.length === 0) {
      // Everyone said no this round; they may be free again soon.
      if (run.declined.size > 0) {
        run.declined.clear()
        this.#scheduleProposal(run, this.#timing.retryMs)
      }
      return
    }
    const handle =
      candidates[Math.floor(this.#random() * candidates.length)] ||
      candidates[0]
    const nonce = toHex(this.#randomBytes(16))
    run.state = 'proposing'
    run.pending = {
      handle,
      nonce,
      timer: setTimeout(() => {
        if (run.pending?.nonce !== nonce) return
        run.pending = null
        run.state = 'idle'
        run.declined.add(handle)
        this.#scheduleProposal(run)
      }, this.#timing.proposeTimeoutMs),
    }
    handle.send({ type: 'propose', nonce })
  }

  #onFrame(run, handle, text) {
    if (run.closed) return
    if (
      typeof text !== 'string' ||
      utf8Encoder.encode(text).length > STRANGERS_MAX_FRAME_BYTES
    ) {
      this.#drop(handle)
      return
    }
    const now = this.#now()
    handle.frames.push(now)
    while (
      handle.frames.length &&
      now - handle.frames[0] > STRANGERS_RATE_WINDOW_MS
    ) {
      handle.frames.shift()
    }
    if (handle.frames.length > STRANGERS_RATE_MAX_FRAMES) {
      this.#drop(handle)
      return
    }
    let frame
    try {
      frame = JSON.parse(text)
    } catch {
      this.#drop(handle)
      return
    }
    if (!frame || typeof frame !== 'object' || Array.isArray(frame)) return
    if (frame.version !== STRANGERS_FRAME_VERSION) return

    if (frame.type === 'propose') this.#onPropose(run, handle, frame)
    else if (frame.type === 'accept') this.#onAccept(run, handle, frame)
    else if (frame.type === 'decline') this.#onDecline(run, handle, frame)
    else if (frame.type === 'msg') this.#onMessage(run, handle, frame)
    else if (frame.type === 'bye') this.#onBye(run, handle)
  }

  #onPropose(run, handle, frame) {
    if (typeof frame.nonce !== 'string' || !NONCE_REGEX.test(frame.nonce)) {
      return
    }
    if (run.state === 'idle') {
      clearTimeout(run.proposeTimer)
      run.proposeTimer = null
      handle.send({ type: 'accept', nonce: frame.nonce })
      this.#match(run, handle)
    } else if (run.state === 'proposing' && run.pending?.handle === handle) {
      // Both proposed to each other: each side matches on the other's
      // propose, no further frame (§4.2).
      this.#match(run, handle)
    } else {
      handle.send({ type: 'decline', nonce: frame.nonce })
    }
  }

  #onAccept(run, handle, frame) {
    const pending = run.pending
    if (
      run.state === 'proposing' &&
      pending?.handle === handle &&
      frame.nonce === pending.nonce
    ) {
      this.#match(run, handle)
      return
    }
    if (run.session === handle) return
    // A late accept: this side has moved on.
    handle.send({ type: 'bye' })
    this.#drop(handle)
  }

  #onDecline(run, handle, frame) {
    const pending = run.pending
    if (
      run.state !== 'proposing' ||
      pending?.handle !== handle ||
      frame.nonce !== pending.nonce
    ) {
      return
    }
    clearTimeout(pending.timer)
    run.pending = null
    run.state = 'idle'
    run.declined.add(handle)
    this.#scheduleProposal(run)
  }

  #onMessage(run, handle, frame) {
    if (run.state !== 'matched' || run.session !== handle) return
    if (!Number.isSafeInteger(frame.seq) || frame.seq <= run.seenSeq) return
    const text = normalizeStrangerText(frame.text)
    if (!text) return
    run.seenSeq = frame.seq
    this.#keep({ from: 'stranger', seq: frame.seq, text, at: this.#now() })
    this.#emit()
  }

  #onBye(run, handle) {
    if (run.session === handle) {
      this.#end(run, 'left')
      return
    }
    if (run.pending?.handle === handle) {
      clearTimeout(run.pending.timer)
      run.pending = null
      run.state = 'idle'
      this.#scheduleProposal(run)
    }
    this.#drop(handle)
  }

  #match(run, handle) {
    clearTimeout(run.pending?.timer)
    clearTimeout(run.proposeTimer)
    clearInterval(run.lookupTimer)
    run.proposeTimer = null
    run.lookupTimer = null
    run.pending = null
    run.state = 'matched'
    run.session = handle
    Promise.resolve(run.swarm.leave?.(run.topic)).catch(() => {})
    for (const other of [...run.handles]) {
      if (other !== handle) this.#drop(other)
    }
    this.#status = 'matched'
    this.#endReason = null
    this.#messages = []
    this.#log('matched')
    this.#emit()
  }

  #end(run, reason) {
    if (run !== this.#run) return
    this.#closeRun(false)
    this.#status = 'ended'
    this.#endReason = reason
    this.#log(`ended: ${reason}`)
    this.#emit()
  }

  #keep(message) {
    this.#messages.push(message)
    if (this.#messages.length > STRANGERS_MAX_KEPT_MESSAGES) {
      this.#messages.shift()
    }
  }

  #emit() {
    if (!this.#destroyed) this.#onUpdate(this.getState())
  }
}
