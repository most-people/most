// WebRTC connections of one voice call (docs/protocol/v2/voice.md §5), shared
// by the web client and the mobile app. No imports: the client passes in how
// to create an RTCPeerConnection and how to send a signal.
//
// There are no timers here. The client calls tick() about once a second; on
// Android a native service does so while the app is in the background, where
// JavaScript timers stop.

const DISCONNECTED_MS = 3000
const ANSWER_TIMEOUT_MS = 10000
// WebRTC never reports a failure when it got no candidates to try.
const CONNECT_TIMEOUT_MS = 30000
const RETRY_MS = [0, 5000, 10000, 20000]
// After this many failed attempts a call that once worked counts as failed.
const FAILED_ATTEMPTS = 3

export const DEFAULT_STUN_URLS = 'stun:stun.l.google.com:19302'

/** @param {string | undefined} urls comma-separated STUN URLs */
export function voiceIceServers(urls) {
  const list = (urls || DEFAULT_STUN_URLS)
    .split(',')
    .map(url => url.trim())
    .filter(url => /^stuns?:/.test(url))
  return list.length > 0 ? [{ urls: list }] : []
}

function fingerprint(sdp) {
  return /^a=fingerprint:(.+)$/m.exec(String(sdp || ''))?.[1].trim() || ''
}

/**
 * @typedef {'connecting' | 'connected' | 'reconnecting' | 'failed'} VoicePeerState
 * @typedef {{ type: string, sdp?: string, candidate?: any }} PeerSignal
 */

export class VoicePeers {
  /** @type {Map<string, any>} */
  #peers = new Map()
  #options

  /**
   * @param {object} options
   * @param {string} options.localSessionId
   * @param {any} options.stream local audio, added to every connection
   * @param {() => any} options.createPeer a new RTCPeerConnection
   * @param {(sessionId: string, signal: any) => void} options.sendSignal
   * @param {(sessionId: string, state: VoicePeerState) => void} [options.onState]
   * @param {(sessionId: string, stream: any) => void} [options.onStream]
   * @param {(error: unknown) => void} [options.onError] for logs: tick() retries
   * @param {() => number} [options.now]
   */
  constructor(options) {
    this.#options = { now: () => Date.now(), ...options }
  }

  /**
   * Connects to a participant. Only the side with the smaller session ID
   * offers; the other one waits for that offer.
   * @param {string} sessionId
   */
  connect(sessionId) {
    if (this.#peers.has(sessionId) || !this.#offers(sessionId)) return
    this.#queueOffer(this.#create(sessionId))
  }

  /**
   * @param {string} sessionId
   * @param {PeerSignal} signal
   */
  handleSignal(sessionId, signal) {
    let entry = this.#peers.get(sessionId)
    if (signal.type === 'offer') {
      if (!signal.sdp || this.#offers(sessionId)) return Promise.resolve()
      // A different certificate means the other side started over.
      const known = fingerprint(entry?.remoteSdp)
      if (entry && known && known !== fingerprint(signal.sdp)) {
        this.close(sessionId)
        entry = null
      }
      entry ||= this.#create(sessionId)
      entry.remoteSdp = signal.sdp
    } else if (signal.type === 'answer') {
      if (!entry || !signal.sdp) return Promise.resolve()
      const known = fingerprint(entry.remoteSdp)
      if (known && known !== fingerprint(signal.sdp)) {
        this.close(sessionId)
        this.connect(sessionId)
        return Promise.resolve()
      }
      entry.remoteSdp = signal.sdp
    } else if (signal.type !== 'candidate' || !signal.candidate) {
      return Promise.resolve()
    }
    // The offering side creates its connection in connect(), never here.
    if (!entry && this.#offers(sessionId)) return Promise.resolve()
    entry ||= this.#create(sessionId)
    const current = entry
    // One at a time: a candidate must not overtake its description.
    current.queue = current.queue.then(() => this.#apply(current, signal))
    return current.queue
  }

  /** Retries connections that broke or whose offer was never answered. */
  tick() {
    const now = this.#options.now()
    for (const entry of [...this.#peers.values()]) {
      if (
        entry.state === 'connecting' &&
        now - entry.since >= CONNECT_TIMEOUT_MS
      )
        this.#setState(entry, 'failed')
      if (entry.retryAt && now >= entry.retryAt) {
        entry.retryAt = 0
        this.#queueOffer(entry, true)
      }
    }
  }

  /** @param {string} sessionId */
  close(sessionId) {
    const entry = this.#peers.get(sessionId)
    if (!entry) return
    this.#peers.delete(sessionId)
    entry.closed = true
    entry.peer.close()
  }

  closeAll() {
    for (const sessionId of [...this.#peers.keys()]) this.close(sessionId)
  }

  /** The network changed: check every connection again without waiting. */
  restart() {
    for (const entry of this.#peers.values()) {
      if (this.#offers(entry.sessionId)) entry.retryAt = this.#options.now()
    }
  }

  #offers(sessionId) {
    return this.#options.localSessionId < sessionId
  }

  #create(sessionId) {
    const peer = this.#options.createPeer()
    const entry = {
      sessionId,
      peer,
      since: this.#options.now(),
      queue: Promise.resolve(),
      candidates: [],
      remoteSdp: '',
      attempts: 0,
      retryAt: 0,
      wasConnected: false,
      state: '',
      closed: false,
    }
    this.#peers.set(sessionId, entry)
    const { stream } = this.#options
    for (const track of stream?.getTracks() || []) peer.addTrack(track, stream)
    peer.addEventListener('icecandidate', event => {
      if (entry.closed || !event.candidate) return
      this.#options.sendSignal(sessionId, {
        type: 'candidate',
        candidate: event.candidate.toJSON(),
      })
    })
    peer.addEventListener('track', event => {
      const [remote] = event.streams
      if (!entry.closed && remote) this.#options.onStream?.(sessionId, remote)
    })
    peer.addEventListener('connectionstatechange', () => this.#changed(entry))
    this.#setState(entry, 'connecting')
    return entry
  }

  #changed(entry) {
    if (entry.closed) return
    const state = entry.peer.connectionState
    if (state === 'connected') {
      entry.wasConnected = true
      entry.attempts = 0
      if (entry.peer.signalingState !== 'have-local-offer') entry.retryAt = 0
      this.#setState(entry, 'connected')
    } else if (state === 'disconnected' || state === 'failed') {
      if (state === 'failed') entry.attempts += 1
      this.#setState(
        entry,
        state === 'failed' &&
          (!entry.wasConnected || entry.attempts >= FAILED_ATTEMPTS)
          ? 'failed'
          : 'reconnecting'
      )
      // A short dropout recovers by itself; a failed connection never does.
      if (this.#offers(entry.sessionId))
        entry.retryAt =
          this.#options.now() +
          (state === 'failed'
            ? RETRY_MS[Math.min(entry.attempts - 1, RETRY_MS.length - 1)]
            : DISCONNECTED_MS)
    }
  }

  #setState(entry, state) {
    // Until a retry succeeds the user keeps seeing the last honest answer.
    if (entry.state === 'failed' && state !== 'connected') return
    if (entry.closed || entry.state === state) return
    entry.state = state
    this.#options.onState?.(entry.sessionId, state)
  }

  #queueOffer(entry, iceRestart = false) {
    // A lost offer or answer is sent again; an answer clears this.
    entry.retryAt = this.#options.now() + ANSWER_TIMEOUT_MS
    entry.queue = entry.queue.then(() => this.#offer(entry, iceRestart))
  }

  async #offer(entry, iceRestart) {
    if (entry.closed) return
    const { peer } = entry
    try {
      await peer.setLocalDescription(
        await peer.createOffer(iceRestart ? { iceRestart: true } : undefined)
      )
      if (!entry.closed && peer.localDescription)
        this.#options.sendSignal(entry.sessionId, {
          type: 'offer',
          sdp: peer.localDescription.sdp,
        })
    } catch (error) {
      if (!entry.closed) this.#options.onError?.(error)
    }
  }

  async #apply(entry, signal) {
    if (entry.closed) return
    const { peer } = entry
    try {
      if (signal.type === 'candidate') {
        if (peer.remoteDescription) await peer.addIceCandidate(signal.candidate)
        else entry.candidates.push(signal.candidate)
        return
      }
      if (signal.type === 'answer') {
        if (peer.signalingState !== 'have-local-offer') return
        await peer.setRemoteDescription({ type: 'answer', sdp: signal.sdp })
        entry.retryAt = 0
        // The answer may come after the state change that asked for a retry.
        if (!entry.closed && peer.connectionState === 'failed')
          entry.retryAt = this.#options.now() + ANSWER_TIMEOUT_MS
      } else {
        await peer.setRemoteDescription({ type: 'offer', sdp: signal.sdp })
        await peer.setLocalDescription(await peer.createAnswer())
        if (!entry.closed && peer.localDescription)
          this.#options.sendSignal(entry.sessionId, {
            type: 'answer',
            sdp: peer.localDescription.sdp,
          })
      }
      for (const candidate of entry.candidates.splice(0))
        await peer.addIceCandidate(candidate).catch(() => {})
    } catch (error) {
      // Bad or outdated SDP and candidates; the next offer starts again.
      if (!entry.closed) this.#options.onError?.(error)
    }
  }
}
