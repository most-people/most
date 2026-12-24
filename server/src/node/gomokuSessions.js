// One random-match Gomoku game (docs/protocol/v2/gomoku.md) per signed-in
// user of this node. A game whose page stopped polling is left: closing the
// tab must not leave the user waiting in the public lobby.
import { GomokuError } from '../core/gomokuMatch.js'

/** At most this many people of one node may be in the lobby or a game. */
export const MAX_GOMOKU_SESSIONS = 8
/** A game not read for this long is left (the page polls every second). */
export const GOMOKU_IDLE_MS = 60 * 1000
const SWEEP_INTERVAL_MS = 15 * 1000

export class GomokuSessions {
  #createMatch
  #maxSessions
  #idleMs
  #now
  #sessions = new Map()
  #sweepTimer = null

  constructor(options) {
    this.#createMatch = options.createMatch
    this.#maxSessions = options.maxSessions ?? MAX_GOMOKU_SESSIONS
    this.#idleMs = options.idleMs ?? GOMOKU_IDLE_MS
    this.#now = options.now || Date.now
    this.#sweepTimer = setInterval(
      () => this.#sweep(),
      options.sweepIntervalMs ?? SWEEP_INTERVAL_MS
    )
    this.#sweepTimer.unref?.()
  }

  getState(owner) {
    const session = this.#touch(owner)
    if (session) return session.match.getState()
    return {
      status: 'idle',
      mode: 'normal',
      endReason: null,
      lobbyPeers: 0,
      messages: [],
      game: null,
    }
  }

  start(owner, mode) {
    return this.#ensure(owner).match.start(mode)
  }

  next(owner, mode) {
    return this.#ensure(owner).match.next(mode)
  }

  leave(owner) {
    const key = this.#key(owner)
    const session = this.#sessions.get(key)
    if (session) {
      session.match.destroy()
      this.#sessions.delete(key)
    }
    return {
      status: 'idle',
      mode: 'normal',
      endReason: null,
      lobbyPeers: 0,
      messages: [],
      game: null,
    }
  }

  block(owner) {
    return this.#active(owner).match.block()
  }

  send(owner, text) {
    return this.#active(owner).match.send(text)
  }

  move(owner, cell) {
    return this.#active(owner).match.move(cell)
  }

  destroy() {
    clearInterval(this.#sweepTimer)
    for (const session of this.#sessions.values()) session.match.destroy()
    this.#sessions.clear()
  }

  #key(owner) {
    const key = String(owner || '').toLowerCase()
    if (!key) throw new GomokuError('Login required', 'LOGIN_REQUIRED')
    return key
  }

  #active(owner) {
    const session = this.#touch(owner)
    if (!session) throw new GomokuError('No opponent', 'NOT_MATCHED')
    return session
  }

  #touch(owner) {
    const session = this.#sessions.get(this.#key(owner))
    if (session) session.lastSeen = this.#now()
    return session
  }

  #ensure(owner) {
    const existing = this.#touch(owner)
    if (existing) return existing
    if (this.#sessions.size >= this.#maxSessions) {
      throw new GomokuError('Too many Gomoku games on this node', 'GOMOKU_BUSY')
    }
    const session = { match: this.#createMatch(), lastSeen: this.#now() }
    this.#sessions.set(this.#key(owner), session)
    return session
  }

  #sweep() {
    const now = this.#now()
    for (const [key, session] of this.#sessions) {
      if (now - session.lastSeen > this.#idleMs) {
        session.match.destroy()
        this.#sessions.delete(key)
      }
    }
  }
}
