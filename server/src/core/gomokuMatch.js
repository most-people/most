// Random-match Gomoku, most-gomoku/1 (docs/protocol/v2/gomoku.md): two
// players meet in one public lobby topic whatever mode each picked, are
// paired at random, play one game in the initiator's mode and may chat in
// plain text until either side leaves. Every lobby visit uses a new swarm with a random key
// pair, and everything lives in memory only. Shared code, so this file
// imports only node: builtins and relative paths; the caller passes a
// factory for the swarm, Protomux, compact-encoding and b4a.
import { randomBytes as nodeRandomBytes } from 'node:crypto'
import { maskObjectionable } from './chatFilter.js'
import { H } from './protocolV2.js'
import { freshLookup } from './topicRefresh.js'
import {
  BLACK,
  WHITE,
  createGame,
  createSetup,
  gameResult,
  isCell,
  isGomokuMode,
  playMove,
} from './gomoku.js'

export const GOMOKU_PROTOCOL = 'most-gomoku/1'
export const GOMOKU_FRAME_VERSION = 1
/** Frames above this size close the connection (§4). */
export const GOMOKU_MAX_FRAME_BYTES = 4096
/** Unicode code points in one chat message (§4.4). */
export const GOMOKU_MAX_TEXT_LENGTH = 1000
export const GOMOKU_PROPOSE_TIMEOUT_MS = 5000
export const GOMOKU_PROPOSE_JITTER_MS = 1000
/** Wait before proposing again once every lobby peer has said no (§4.2). */
export const GOMOKU_RETRY_MS = 2000
/**
 * Re-lookups come quickly at first: two players who enter together can miss
 * each other in the first query, which takes seconds on the public DHT. A
 * longer wait means an empty lobby, so they slow down again (§3).
 */
export const GOMOKU_FAST_LOOKUP_MS = 1500
export const GOMOKU_FAST_LOOKUP_WINDOW_MS = 30 * 1000
export const GOMOKU_LOOKUP_INTERVAL_MS = 5000
/**
 * Dials at once. Players who vanished stay announced for a while and each
 * takes about 10 s to fail; with Hyperswarm's default of 3 a few dozen of
 * them kept the live opponent queued for a minute (real network, 2026-12-25).
 */
export const GOMOKU_MAX_PARALLEL = 32
export const GOMOKU_RATE_WINDOW_MS = 10 * 1000
export const GOMOKU_RATE_MAX_FRAMES = 30
/**
 * Session frames this side sends per rate window: well under the peer's
 * limit, so frames bunched up in transit still pass it (§4.4).
 */
export const GOMOKU_SEND_MAX_FRAMES = 20
/** Messages kept for the page; older ones are dropped from memory. */
export const GOMOKU_MAX_KEPT_MESSAGES = 500
/** Time for a bye to leave before the swarm is destroyed. */
const BYE_GRACE_MS = 250
/** Longest a closed swarm is kept to withdraw its announcement (§3). */
const WITHDRAW_TIMEOUT_MS = 10 * 1000
const NONCE_REGEX = /^[0-9a-f]{32}$/
const TWO_32 = 2 ** 32

const utf8Encoder = new TextEncoder()

/**
 * Leaves the lobby and takes the announcement back. Hyperswarm's own leave()
 * withdraws nothing when the first announce has not finished, which is the
 * usual case for a quick match, so this looks the records up and removes
 * them.
 */
async function withdraw(run) {
  try {
    await run.swarm.leave?.(run.topic)
    await run.swarm.dht?.unannounce?.(run.topic, run.swarm.keyPair)
  } catch {
    // Offline or already destroyed: the records expire on their own.
  }
}

export class GomokuError extends Error {
  constructor(message, code = 'VALIDATION_ERROR') {
    super(message)
    this.name = code === 'VALIDATION_ERROR' ? 'ValidationError' : 'GomokuError'
    this.code = code
  }
}

function toHex(bytes) {
  let hex = ''
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0')
  return hex
}

function hexToBytes(hex) {
  const bytes = new Uint8Array(hex.length / 2)
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  }
  return bytes
}

function compareBytes(a, b) {
  const length = Math.min(a.length, b.length)
  for (let i = 0; i < length; i += 1) {
    if (a[i] !== b[i]) return a[i] - b[i]
  }
  return a.length - b.length
}

/** lobbyTopic = H("gomoku/lobby"), one lobby for every mode (§3). */
export function deriveLobbyTopic() {
  return H('gomoku/lobby')
}

/**
 * seed = H("gomoku/setup", mode ‖ 0x00 ‖ initiatorNonce ‖ responderNonce)
 * (§5.1).
 */
export function deriveGameSeed(mode, initiatorNonce, responderNonce) {
  return H(
    'gomoku/setup',
    mode,
    new Uint8Array([0]),
    hexToBytes(initiatorNonce),
    hexToBytes(responderNonce)
  )
}

/**
 * draw(n) for §5.2: 32-bit big-endian words from
 * H("gomoku/draw", seed ‖ u32be(block)), rejection-sampled into [0, n).
 */
export function createSeedDraw(seed) {
  let block = 0
  let words = []
  const nextWord = () => {
    if (!words.length) {
      const counter = new Uint8Array(4)
      new DataView(counter.buffer).setUint32(0, block)
      block += 1
      const digest = H('gomoku/draw', seed, counter)
      const view = new DataView(
        digest.buffer,
        digest.byteOffset,
        digest.byteLength
      )
      words = []
      for (let i = 0; i < 8; i += 1) words.push(view.getUint32(i * 4))
    }
    return words.shift()
  }
  return n => {
    const limit = TWO_32 - (TWO_32 % n)
    for (;;) {
      const word = nextWord()
      if (word < limit) return word % n
    }
  }
}

/** The opening board and the initiator's color for a mode and seed (§5). */
export function deriveGameSetup(mode, seed) {
  return {
    cells: createSetup(mode, createSeedDraw(seed)),
    initiatorColor: seed[0] % 2 === 0 ? BLACK : WHITE,
  }
}

/** JSON with a fixed key order; the receiver does not rely on it. */
export function encodeGomokuFrame(frame) {
  const ordered = { type: frame.type, version: GOMOKU_FRAME_VERSION }
  for (const key of ['nonce', 'salt', 'mode', 'seq', 'cell', 'text']) {
    if (frame[key] !== undefined) ordered[key] = frame[key]
  }
  return JSON.stringify(ordered)
}

/** The trimmed text, or null when it is empty or too long (§4.4). */
export function normalizeGomokuText(text) {
  if (typeof text !== 'string') return null
  const trimmed = text.trim()
  if (!trimmed) return null
  if ([...trimmed].length > GOMOKU_MAX_TEXT_LENGTH) return null
  return trimmed
}

const colorName = color =>
  color === BLACK ? 'black' : color === WHITE ? 'white' : null

/**
 * One person's random-match Gomoku. Status: idle (not in the lobby),
 * searching (in the lobby, possibly proposing), matched (playing or done
 * playing, still connected), ended (the opponent left or broke the rules).
 */
export class GomokuMatch {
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
  // The mode this side picked; #mode is the one on screen, which a match
  // sets to the initiator's (§4.2).
  #preferredMode = 'normal'
  #mode = 'normal'
  #endReason = null
  #messages = []
  #game = null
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
      proposeTimeoutMs: options.proposeTimeoutMs ?? GOMOKU_PROPOSE_TIMEOUT_MS,
      jitterMs: options.jitterMs ?? GOMOKU_PROPOSE_JITTER_MS,
      retryMs: options.retryMs ?? GOMOKU_RETRY_MS,
      fastLookupMs: options.fastLookupMs ?? GOMOKU_FAST_LOOKUP_MS,
      fastLookupWindowMs:
        options.fastLookupWindowMs ?? GOMOKU_FAST_LOOKUP_WINDOW_MS,
      lookupIntervalMs: options.lookupIntervalMs ?? GOMOKU_LOOKUP_INTERVAL_MS,
    }
  }

  getState() {
    const run = this.#run
    return {
      status: this.#status,
      mode: this.#mode,
      endReason: this.#endReason,
      lobbyPeers: run && this.#status === 'searching' ? run.handles.size : 0,
      messages: this.#messages.map(message => ({ ...message })),
      game: this.#gameState(),
    }
  }

  /**
   * Enters the lobby with a new key pair. While searching, another mode only
   * changes what this side proposes next: the lobby is shared, so the search
   * goes on. While matched, the mode already picked is a no-op and another
   * one starts a new search, which a game still in progress refuses.
   */
  start(mode = this.#preferredMode) {
    this.#ensureAlive()
    if (!isGomokuMode(mode)) throw new GomokuError('Unknown game mode')
    const active = this.#status === 'searching' || this.#status === 'matched'
    if (active && mode === this.#preferredMode) return this.getState()
    if (this.#status === 'searching') {
      this.#preferredMode = mode
      this.#mode = mode
      this.#emit()
      return this.getState()
    }
    if (this.#status === 'matched' && this.#game?.state.turn) {
      throw new GomokuError(
        'Finish or leave the game first',
        'GAME_IN_PROGRESS'
      )
    }
    if (active) this.#closeRun(true)
    this.#preferredMode = mode
    this.#mode = mode
    this.#messages = []
    this.#game = null
    this.#endReason = null
    this.#status = 'searching'
    this.#openRun()
    this.#emit()
    return this.getState()
  }

  /** Ends the current game (or search) and looks for a new opponent. */
  next(mode = this.#preferredMode) {
    this.#ensureAlive()
    if (!isGomokuMode(mode)) throw new GomokuError('Unknown game mode')
    this.#closeRun(true)
    this.#status = 'idle'
    return this.start(mode)
  }

  /** Ends everything and forgets the game and messages. */
  leave() {
    if (this.#destroyed) return this.getState()
    this.#closeRun(true)
    this.#status = 'idle'
    this.#endReason = null
    this.#messages = []
    this.#game = null
    this.#emit()
    return this.getState()
  }

  /**
   * Ends the game at once and hides the opponent's messages (§6). Works on
   * an ended game too, to hide what was said. Matching is anonymous, so the
   * same person can be matched again later.
   */
  block() {
    this.#ensureAlive()
    if (this.#status === 'matched' && this.#run?.session) {
      this.#closeRun(true)
    } else if (this.#status !== 'ended') {
      throw new GomokuError('No opponent', 'NOT_MATCHED')
    }
    this.#status = 'ended'
    this.#endReason = 'blocked'
    this.#messages = this.#messages.filter(
      message => message.from !== 'opponent'
    )
    this.#log('ended: blocked')
    this.#emit()
    return this.getState()
  }

  send(input) {
    const run = this.#requireSession()
    const normalized = normalizeGomokuText(input)
    if (!normalized) {
      throw new GomokuError(
        `Message must be 1–${GOMOKU_MAX_TEXT_LENGTH} characters`
      )
    }
    // The local word filter (§6) masks what this side sends as well.
    const text = maskObjectionable(normalized).text
    const seq = run.sentSeq + 1
    // Escaped characters can push a short text over the frame limit, which
    // would make the opponent close the connection (§4.4).
    const encoded = encodeGomokuFrame({ type: 'msg', seq, text })
    if (utf8Encoder.encode(encoded).length > GOMOKU_MAX_FRAME_BYTES) {
      throw new GomokuError('Message is too large to send')
    }
    this.#takeSendSlot(run)
    run.sentSeq = seq
    run.session.send({ type: 'msg', seq, text })
    this.#keep({ from: 'me', seq, text, at: this.#now() })
    this.#emit()
    return { seq }
  }

  /** Plays `cell` for this side (§4.3). */
  move(cell) {
    const run = this.#requireSession()
    const game = this.#game
    if (!game.state.turn) {
      throw new GomokuError('The game is over', 'GAME_OVER')
    }
    if (game.state.turn !== game.myColor) {
      throw new GomokuError('Not your turn', 'NOT_YOUR_TURN')
    }
    const next = isCell(cell) ? playMove(game.state, cell) : null
    if (!next) throw new GomokuError('Illegal move', 'ILLEGAL_MOVE')
    this.#takeSendSlot(run)
    const seq = run.sentSeq + 1
    run.sentSeq = seq
    game.state = next
    run.session.send({ type: 'move', seq, cell })
    this.#emit()
    return this.getState()
  }

  destroy() {
    if (this.#destroyed) return
    this.#closeRun(true)
    this.#destroyed = true
    this.#status = 'idle'
    this.#messages = []
    this.#game = null
  }

  #ensureAlive() {
    if (this.#destroyed) {
      throw new GomokuError('Gomoku has stopped', 'STOPPED')
    }
  }

  /**
   * Counts one session frame against this side's send budget, or refuses
   * it: going over the peer's limit would close the game (§4.4).
   */
  #takeSendSlot(run) {
    const now = this.#now()
    const sent = run.sentFrames
    while (sent.length && now - sent[0] > GOMOKU_RATE_WINDOW_MS) sent.shift()
    if (sent.length >= GOMOKU_SEND_MAX_FRAMES) {
      throw new GomokuError('Sending too fast, wait a moment', 'RATE_LIMITED')
    }
    sent.push(now)
  }

  #requireSession() {
    this.#ensureAlive()
    const run = this.#run
    if (this.#status !== 'matched' || !run?.session || !this.#game) {
      throw new GomokuError('No opponent', 'NOT_MATCHED')
    }
    return run
  }

  #gameState() {
    const game = this.#game
    if (!game) return null
    const { state, myColor } = game
    const outcome = gameResult(state)
    const mine = colorName(myColor)
    let result = null
    if (outcome === 'draw') result = 'draw'
    else if (outcome) result = outcome === mine ? 'win' : 'lose'
    return {
      cells: [...state.cells],
      turn: colorName(state.turn),
      myColor: mine,
      lastMove: state.lastMove,
      moves: state.moves,
      winLine: state.winLine ? [...state.winLine] : null,
      result,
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
      sentFrames: [],
      seenSeq: 0,
      closed: false,
      withdrawn: null,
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
    this.#scheduleLookup(run, 0)
  }

  #scheduleLookup(run, waited) {
    const { fastLookupMs, fastLookupWindowMs, lookupIntervalMs } = this.#timing
    const delay = waited < fastLookupWindowMs ? fastLookupMs : lookupIntervalMs
    run.lookupTimer = setTimeout(() => {
      freshLookup(run.discovery)
      this.#scheduleLookup(run, waited + delay)
    }, delay)
  }

  /** Stops the run; sends bye first when a game is open and asked to. */
  #closeRun(sayBye) {
    const run = this.#run
    if (!run || run.closed) return
    run.closed = true
    this.#run = null
    this.#clearTimers(run)
    if (sayBye && run.session) run.session.send({ type: 'bye' })
    // The swarm outlives its connections until the announcement is gone, or
    // later players would keep dialling a key nobody answers.
    let timer = null
    const timeout = new Promise(resolve => {
      timer = setTimeout(resolve, WITHDRAW_TIMEOUT_MS)
      timer.unref?.()
    })
    const destroy = async () => {
      for (const handle of [...run.handles]) this.#drop(handle)
      await Promise.race([(run.withdrawn ??= withdraw(run)), timeout])
      clearTimeout(timer)
      await run.swarm.destroy()
    }
    if (sayBye && run.session) {
      setTimeout(() => destroy().catch(() => {}), BYE_GRACE_MS)
    } else destroy().catch(() => {})
  }

  #clearTimers(run) {
    clearTimeout(run.lookupTimer)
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
      protocol: GOMOKU_PROTOCOL,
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
      if (!channel.closed) message.send(encodeGomokuFrame(frame))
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
    // Kept with the nonce: the user may switch modes before the answer.
    const mode = this.#preferredMode
    run.state = 'proposing'
    run.pending = {
      handle,
      nonce,
      mode,
      timer: setTimeout(() => {
        if (run.pending?.nonce !== nonce) return
        run.pending = null
        run.state = 'idle'
        run.declined.add(handle)
        this.#scheduleProposal(run)
      }, this.#timing.proposeTimeoutMs),
    }
    handle.send({ type: 'propose', nonce, mode })
  }

  #onFrame(run, handle, text) {
    if (run.closed) return
    if (
      typeof text !== 'string' ||
      utf8Encoder.encode(text).length > GOMOKU_MAX_FRAME_BYTES
    ) {
      this.#drop(handle)
      return
    }
    const now = this.#now()
    handle.frames.push(now)
    while (
      handle.frames.length &&
      now - handle.frames[0] > GOMOKU_RATE_WINDOW_MS
    ) {
      handle.frames.shift()
    }
    if (handle.frames.length > GOMOKU_RATE_MAX_FRAMES) {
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
    if (frame.version !== GOMOKU_FRAME_VERSION) return

    if (frame.type === 'propose') this.#onPropose(run, handle, frame)
    else if (frame.type === 'accept') this.#onAccept(run, handle, frame)
    else if (frame.type === 'decline') this.#onDecline(run, handle, frame)
    else if (frame.type === 'msg') this.#onMessage(run, handle, frame)
    else if (frame.type === 'move') this.#onMove(run, handle, frame)
    else if (frame.type === 'bye') this.#onBye(run, handle)
  }

  #onPropose(run, handle, frame) {
    if (typeof frame.nonce !== 'string' || !NONCE_REGEX.test(frame.nonce)) {
      return
    }
    // A mode this side does not know cannot be played (§4.2).
    if (!isGomokuMode(frame.mode)) {
      handle.send({ type: 'decline', nonce: frame.nonce })
      return
    }
    if (run.state === 'idle') {
      clearTimeout(run.proposeTimer)
      run.proposeTimer = null
      const salt = toHex(this.#randomBytes(16))
      handle.send({ type: 'accept', nonce: frame.nonce, salt })
      this.#match(run, handle, {
        initiator: false,
        mode: frame.mode,
        seed: deriveGameSeed(frame.mode, frame.nonce, salt),
      })
    } else if (run.state === 'proposing' && run.pending?.handle === handle) {
      // Both proposed to each other: each side matches on the other's
      // propose, no further frame. The side with the smaller ephemeral
      // public key is the initiator: its mode is played and its nonce
      // comes first (§4.2).
      const local = handle.noise.publicKey
      const remote = handle.noise.remotePublicKey
      const initiator = compareBytes(local, remote) < 0
      const mine = run.pending.nonce
      const mode = initiator ? run.pending.mode : frame.mode
      this.#match(run, handle, {
        initiator,
        mode,
        seed: initiator
          ? deriveGameSeed(mode, mine, frame.nonce)
          : deriveGameSeed(mode, frame.nonce, mine),
      })
    } else {
      handle.send({ type: 'decline', nonce: frame.nonce })
    }
  }

  #onAccept(run, handle, frame) {
    const pending = run.pending
    if (
      run.state === 'proposing' &&
      pending?.handle === handle &&
      frame.nonce === pending.nonce &&
      typeof frame.salt === 'string' &&
      NONCE_REGEX.test(frame.salt)
    ) {
      this.#match(run, handle, {
        initiator: true,
        mode: pending.mode,
        seed: deriveGameSeed(pending.mode, pending.nonce, frame.salt),
      })
      return
    }
    if (run.session === handle) return
    // A late or malformed accept: this side has moved on.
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

  #acceptSeq(run, handle, frame) {
    if (run.state !== 'matched' || run.session !== handle) return false
    return Number.isSafeInteger(frame.seq) && frame.seq > run.seenSeq
  }

  #onMessage(run, handle, frame) {
    if (!this.#acceptSeq(run, handle, frame)) return
    const normalized = normalizeGomokuText(frame.text)
    if (!normalized) return
    run.seenSeq = frame.seq
    const { text } = maskObjectionable(normalized)
    this.#keep({ from: 'opponent', seq: frame.seq, text, at: this.#now() })
    this.#emit()
  }

  #onMove(run, handle, frame) {
    if (!this.#acceptSeq(run, handle, frame)) return
    run.seenSeq = frame.seq
    const game = this.#game
    const theirs = game.myColor === BLACK ? WHITE : BLACK
    const next =
      game.state.turn === theirs && isCell(frame.cell)
        ? playMove(game.state, frame.cell)
        : null
    if (!next) {
      // Both sides run the same rules, so an illegal move means a broken
      // or dishonest peer: the game cannot continue (§4.3).
      this.#closeRun(true)
      this.#status = 'ended'
      this.#endReason = 'invalid'
      this.#log('ended: invalid move')
      this.#emit()
      return
    }
    game.state = next
    this.#emit()
  }

  #onBye(run, handle) {
    if (run.session === handle) {
      if (run.sentSeq === 0 && run.seenSeq === 0) {
        // Nothing played or said yet: most likely our accept reached the
        // proposer after its timeout (§4.2). Look for someone else.
        this.#log('bye before the first frame: searching again')
        this.#closeRun(false)
        this.#status = 'idle'
        this.start()
        return
      }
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

  #match(run, handle, { initiator, mode, seed }) {
    clearTimeout(run.pending?.timer)
    clearTimeout(run.proposeTimer)
    clearTimeout(run.lookupTimer)
    run.proposeTimer = null
    run.lookupTimer = null
    run.pending = null
    run.state = 'matched'
    run.session = handle
    run.withdrawn = withdraw(run)
    for (const other of [...run.handles]) {
      if (other !== handle) this.#drop(other)
    }
    this.#mode = mode
    const setup = deriveGameSetup(mode, seed)
    const theirs = setup.initiatorColor === BLACK ? WHITE : BLACK
    this.#game = {
      state: createGame(setup.cells),
      myColor: initiator ? setup.initiatorColor : theirs,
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
    if (this.#messages.length > GOMOKU_MAX_KEPT_MESSAGES) {
      this.#messages.shift()
    }
  }

  #emit() {
    if (!this.#destroyed) this.#onUpdate(this.getState())
  }
}
