// One stranger chat (docs/protocol/v2/strangers.md) per signed-in user of
// this node. A chat whose page stopped polling is ended: closing the tab
// must not leave the user waiting in the public lobby.
import { StrangersError } from '../core/strangers.js'

/** At most this many people of one node may be in the lobby or a chat. */
export const MAX_STRANGER_SESSIONS = 8
/** A chat not read for this long is left (the page polls every second). */
export const STRANGER_IDLE_MS = 60 * 1000
const SWEEP_INTERVAL_MS = 15 * 1000

export class StrangersSessions {
  #createChat
  #maxSessions
  #idleMs
  #now
  #sessions = new Map()
  #sweepTimer = null

  constructor(options) {
    this.#createChat = options.createChat
    this.#maxSessions = options.maxSessions ?? MAX_STRANGER_SESSIONS
    this.#idleMs = options.idleMs ?? STRANGER_IDLE_MS
    this.#now = options.now || Date.now
    this.#sweepTimer = setInterval(
      () => this.#sweep(),
      options.sweepIntervalMs ?? SWEEP_INTERVAL_MS
    )
    this.#sweepTimer.unref?.()
  }

  getState(owner) {
    const session = this.#touch(owner)
    if (session) return session.chat.getState()
    return { status: 'idle', endReason: null, lobbyPeers: 0, messages: [] }
  }

  start(owner) {
    return this.#ensure(owner).chat.start()
  }

  next(owner) {
    return this.#ensure(owner).chat.next()
  }

  leave(owner) {
    const key = this.#key(owner)
    const session = this.#sessions.get(key)
    if (session) {
      session.chat.destroy()
      this.#sessions.delete(key)
    }
    return { status: 'idle', endReason: null, lobbyPeers: 0, messages: [] }
  }

  send(owner, text) {
    const session = this.#touch(owner)
    if (!session) {
      throw new StrangersError('No stranger to talk to', 'NOT_MATCHED')
    }
    return session.chat.send(text)
  }

  destroy() {
    clearInterval(this.#sweepTimer)
    for (const session of this.#sessions.values()) session.chat.destroy()
    this.#sessions.clear()
  }

  #key(owner) {
    const key = String(owner || '').toLowerCase()
    if (!key) throw new StrangersError('Login required', 'LOGIN_REQUIRED')
    return key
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
      throw new StrangersError(
        'Too many stranger chats on this node',
        'STRANGERS_BUSY'
      )
    }
    const session = { chat: this.#createChat(), lastSeen: this.#now() }
    this.#sessions.set(this.#key(owner), session)
    return session
  }

  #sweep() {
    const now = this.#now()
    for (const [key, session] of this.#sessions) {
      if (now - session.lastSeen > this.#idleMs) {
        session.chat.destroy()
        this.#sessions.delete(key)
      }
    }
  }
}
