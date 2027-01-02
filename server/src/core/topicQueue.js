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
const BACKGROUND_LOOKUPS = 12
/** Lookups at the same time, besides those, for topics just added. */
const URGENT_LOOKUPS = 8
/** A topic counts as just added while its scheduled re-lookups run. */
const URGENT_MS = 90_000
// HyperDHT's default of 80 sent about 55 requests per second on that server, so
// one round over 600 topics, at some 75 requests each, would take a quarter of
// an hour; the DHT forgets an announce after 20 minutes.
const REQUEST_WINDOW = 240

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
 * Queues the topic lookups of a swarm. Join a topic with `restored: true`
 * when it was there before this start, so new ones go first.
 */
export function queueTopicLookups(swarm) {
  swarm.dht.io.congestion._maxWindow = REQUEST_WINDOW
  const urgent = new Lane(URGENT_LOOKUPS, 1)
  // Topics never announced since the start go before those due again.
  const background = new Lane(BACKGROUND_LOOKUPS, 2)
  const join = swarm.join.bind(swarm)

  swarm.join = (topic, options = {}) => {
    const existing = swarm.status(topic)
    if (existing && !existing.destroyed) return join(topic, options)
    const { server = true, client = true, limit, restored = false } = options
    // Neither server nor client: creates the topic without a lookup.
    const session = join(topic, {
      ...options,
      server: false,
      client: false,
      onerror: () => {},
    })
    queueLookups(session.discovery, restored)
    session.refresh({ server, client, limit }).catch(options.onerror || noop)
    return session
  }

  function queueLookups(discovery, restored) {
    const urgentUntil = restored ? 0 : Date.now() + URGENT_MS
    const lookUp = discovery._refresh.bind(discovery)
    const abort = discovery._abort.bind(discovery)
    let waiting = null

    discovery._refresh = async () => {
      // A lookup in another mode replaces the one still waiting.
      waiting?.cancel()
      // Without `server` someone is waiting for a download.
      const isUrgent = !discovery.isServer || Date.now() < urgentUntil
      const lane = isUrgent ? urgent : background
      const turn = lane.wait(isUrgent || !discovery._closestNodes ? 0 : 1)
      waiting = turn
      const granted = await turn.granted
      if (waiting === turn) waiting = null
      if (!granted) return
      try {
        if (!discovery.destroyed && !discovery.suspended) await lookUp()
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
