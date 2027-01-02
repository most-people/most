// Hyperswarm looks up and announces every topic by itself: all at once after
// a start, and each again every ten minutes. HyperDHT sends only so many
// requests per second and keeps the rest in one line, so with hundreds of
// channels no announce ever finished, and a channel or account added later
// waited behind all of them (x.most.red with 559 channels, 2027-01-02,
// docs/validation-status.md). Here each swarm runs a few lookups at a time,
// and topics the user just added do not wait for the old ones.
//
// This relies on internals of the pinned Hyperswarm version;
// server/tests/unit/topicQueue.test.js checks them against the real package.

/** Lookups at the same time for topics that were there before. */
const BACKGROUND_LOOKUPS = 8
/** Lookups at the same time, besides those, for topics just added. */
const URGENT_LOOKUPS = 8
/** A topic counts as just added while its scheduled re-lookups run. */
const URGENT_MS = 90_000

// The DHT forgets an announce after 20 minutes. Announcing takes some 150
// requests, most of them to find the 20 nodes closest to the topic, so a swarm
// with more topics than this renews at the nodes it found before, with some 40.
const MANY_TOPICS = 100
/** Every so many announces, search again: closer nodes may have come up. */
const SEARCH_EVERY = 6
/** Search again when fewer of the 20 nodes still answer. */
const MIN_NODES = 12
/** HyperDHT repeats a request 5 times, which for hundreds of topics adds up. */
const RETRIES = 2
/** With lookups waiting, a topic looked up this recently is not due again. */
const RECENT_MS = 5 * 60_000

class Lane {
  #free
  #lines

  constructor(limit, lines) {
    this.#free = limit
    this.#lines = Array.from({ length: lines }, () => [])
  }

  /** `granted` resolves to true in turn, or to false once cancelled. */
  wait(line) {
    const entry = {}
    entry.granted = new Promise(resolve => {
      entry.resolve = resolve
    })
    entry.cancel = () => {
      const index = this.#lines[line].indexOf(entry)
      if (index === -1) return
      this.#lines[line].splice(index, 1)
      entry.resolve(false)
    }
    this.#lines[line].push(entry)
    this.#next()
    return entry
  }

  get busy() {
    return this.#lines.some(line => line.length > 0)
  }

  done() {
    this.#free += 1
    this.#next()
  }

  #next() {
    while (this.#free > 0) {
      const entry = this.#lines.find(line => line.length > 0)?.shift()
      if (!entry) return
      this.#free -= 1
      entry.resolve(true)
    }
  }
}

/**
 * Queues the topic lookups of a swarm. Options for `swarm.join`:
 * - `restored`: the topic was there before this start, so new ones go first.
 * - `priority`: never wait for the other topics, not even to renew.
 */
export function queueTopicLookups(swarm) {
  const urgent = new Lane(URGENT_LOOKUPS, 1)
  // An announce that would lapse goes before topics never announced: renewing
  // is cheap, and a long first round must not undo its own beginning.
  const background = new Lane(BACKGROUND_LOOKUPS, 2)
  const join = swarm.join.bind(swarm)
  const announce = swarm.dht.announce.bind(swarm.dht)
  const announceOptions = new Map()

  swarm.dht.announce = (topic, keyPair, relayAddresses, options) =>
    announce(topic, keyPair, relayAddresses, {
      ...options,
      ...announceOptions.get(topic),
    })

  swarm.join = (topic, options = {}) => {
    const existing = swarm.status(topic)
    if (existing && !existing.destroyed) return join(topic, options)
    const { server = true, client = true, limit } = options
    // Neither server nor client: creates the topic without a lookup.
    const session = join(topic, {
      ...options,
      server: false,
      client: false,
      onerror: () => {},
    })
    queueLookups(session.discovery, options)
    session.refresh({ server, client, limit }).catch(options.onerror || noop)
    return session
  }

  function queueLookups(discovery, { restored = false, priority = false }) {
    const urgentUntil = restored ? 0 : Date.now() + URGENT_MS
    const lookUp = discovery._refresh.bind(discovery)
    const abort = discovery._abort.bind(discovery)
    const { topic } = discovery
    let waiting = null
    let calls = 0
    let announcedAt = 0
    let renewals = 0

    const lookUpWith = async options => {
      announceOptions.set(topic, options)
      try {
        await lookUp()
      } finally {
        announceOptions.delete(topic)
      }
    }

    const announceCheaply = async isCurrent => {
      const known = discovery._closestNodes?.length || 0
      if (known >= MIN_NODES && renewals < SEARCH_EVERY - 1) {
        renewals += 1
        try {
          await lookUpWith({ onlyClosestNodes: true, retries: RETRIES })
          if (discovery._closestNodes.length >= MIN_NODES) return
        } catch {
          // None of them answered; search below.
        }
        if (!isCurrent()) return
      }
      renewals = 0
      await lookUpWith({ retries: RETRIES })
    }

    discovery._refresh = async () => {
      const call = ++calls
      const isCurrent = () =>
        call === calls && !discovery.destroyed && !discovery.suspended
      // A lookup in another mode replaces the one still waiting.
      waiting?.cancel()
      const { isServer } = discovery
      // Without `server` someone is waiting for a download.
      const isUrgent = priority || !isServer || Date.now() < urgentUntil
      const manyTopics = swarm._discovery.size > MANY_TOPICS
      // The re-lookups of hundreds of quiet channels would fill the queue. The
      // timer of the last lookup stays, so the topic is still renewed in time.
      const isRecent = Date.now() - announcedAt < RECENT_MS
      if (!isUrgent && manyTopics && isRecent && background.busy) return

      const lane = isUrgent ? urgent : background
      const turn = lane.wait(isUrgent || announcedAt ? 0 : 1)
      waiting = turn
      const granted = await turn.granted
      if (waiting === turn) waiting = null
      if (!granted) return
      try {
        if (discovery.destroyed || discovery.suspended) return
        if (isUrgent || !manyTopics) await lookUp()
        else await announceCheaply(isCurrent)
        announcedAt = isServer ? Date.now() : 0
      } finally {
        lane.done()
      }
    }
    // Leaving a topic waits for its lookup, which may not have started.
    discovery._abort = log => {
      waiting?.cancel()
      return abort(log)
    }
  }
}

function noop() {}
