// HyperDHT blind relay for peers that cannot holepunch (both behind
// randomizing NATs). It forwards encrypted bytes it cannot read. The key pair
// comes from a persisted seed, so the public key printed on start stays the
// same across restarts; clients set it as relayThrough.
//
//   node scripts/blind-relay.js --seed-file /var/lib/most-relay/seed [--port 49740]
//   node scripts/blind-relay.js --seed-file seed --bootstrap '[{"host":"20.20.0.2","port":49737}]'
//
// Limits (0 = unlimited). A session is one peer's connection to the relay;
// each relayed peer-to-peer connection uses one session on each side.
//   --max-sessions 256              concurrent sessions in total
//   --max-sessions-per-peer 16      concurrent sessions per peer public key
//   --max-session-bytes 10737418240 relayed bytes per session, both directions
// Defaults: chat and file transfers share a connection, so the byte limit
// equals the default maxFileSizeBytes (10 GiB) and a relayed download of the
// largest allowed file still fits; it only stops runaway traffic. A node opens
// one session per relayed peer, so 16 per key covers a member with 16 relayed
// peers at once; 256 bounds the relay at 16 such members. Peer keys are free
// to create, so the per-peer limit stops misbehaving clients, not attackers.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const require = createRequire(import.meta.url)
const swarmRequire = createRequire(require.resolve('hyperswarm'))
const dhtRequire = createRequire(swarmRequire.resolve('hyperdht'))
const DHT = swarmRequire('hyperdht')
const { Server: BlindRelayServer } = dhtRequire('blind-relay')

export const DEFAULT_LIMITS = {
  maxSessions: 256,
  maxSessionsPerPeer: 16,
  maxSessionBytes: 10 * 1024 * 1024 * 1024,
}
const BYTE_CHECK_INTERVAL = 1000

// Accepts relay sessions on dht.createServer within the limits. Returns
// { onconnection, stats, close }.
export function createLimitedRelay(dht, limits = {}) {
  const { maxSessions, maxSessionsPerPeer, maxSessionBytes } = {
    ...DEFAULT_LIMITS,
    ...limits,
  }
  const relay = new BlindRelayServer({
    createStream: streamOptions => dht.createRawStream(streamOptions),
  })
  const stats = {
    sessions: 0,
    open: 0,
    rejectedTotal: 0,
    rejectedPerPeer: 0,
    closedBytes: 0,
  }
  const perPeer = new Map()
  // Relayed streams by pairing token. Native relaying counts each direction
  // only as bytesReceived on the stream that receives it, so a session's
  // traffic is the bytes received by both streams of each of its pairs.
  const pairs = new Map()
  const sessions = new Set()

  function sessionBytes(entry) {
    let total = 0
    for (const token of entry.tokens) {
      for (const stream of pairs.get(token) || []) {
        total += stream.bytesReceived
      }
    }
    return total
  }

  const timer = maxSessionBytes
    ? setInterval(() => {
        for (const entry of sessions) {
          if (entry.closing || sessionBytes(entry) <= maxSessionBytes) continue
          entry.closing = true
          stats.closedBytes += 1
          for (const token of entry.tokens) {
            for (const stream of pairs.get(token) || []) stream.destroy()
          }
          entry.socket.destroy()
        }
      }, BYTE_CHECK_INTERVAL)
    : null
  timer?.unref()

  function onconnection(socket) {
    socket.on('error', () => {})
    const peer = socket.remotePublicKey.toString('hex')
    const peerOpen = perPeer.get(peer) || 0
    if (maxSessions && stats.open >= maxSessions) {
      stats.rejectedTotal += 1
      socket.destroy()
      return
    }
    if (maxSessionsPerPeer && peerOpen >= maxSessionsPerPeer) {
      stats.rejectedPerPeer += 1
      socket.destroy()
      return
    }
    stats.sessions += 1
    stats.open += 1
    perPeer.set(peer, peerOpen + 1)
    const entry = { socket, tokens: new Set(), closing: false }
    sessions.add(entry)
    socket.on('close', () => {
      stats.open -= 1
      const left = perPeer.get(peer) - 1
      if (left) perPeer.set(peer, left)
      else perPeer.delete(peer)
      sessions.delete(entry)
    })
    const session = relay.accept(socket, { id: socket.remotePublicKey })
    session.on('error', () => {})
    session.on('pair', (isInitiator, token, stream) => {
      const key = token.toString('hex')
      if (!pairs.has(key)) pairs.set(key, new Set())
      pairs.get(key).add(stream)
      entry.tokens.add(key)
      stream.on('close', () => {
        const streams = pairs.get(key)
        streams?.delete(stream)
        if (streams?.size === 0) pairs.delete(key)
      })
    })
  }

  async function close() {
    if (timer) clearInterval(timer)
    await relay.close()
  }

  return { onconnection, stats, close }
}

function args() {
  const out = {}
  const argv = process.argv.slice(2)
  for (let i = 0; i < argv.length; i += 2) out[argv[i].slice(2)] = argv[i + 1]
  return out
}

function loadSeed(file) {
  if (fs.existsSync(file)) {
    return Buffer.from(fs.readFileSync(file, 'utf8').trim(), 'hex')
  }
  const seed = crypto.randomBytes(32)
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true })
  fs.writeFileSync(file, seed.toString('hex'), { mode: 0o600 })
  return seed
}

function limitOption(value, name) {
  if (value === undefined) return undefined
  const number = Number(value)
  if (!Number.isSafeInteger(number) || number < 0) {
    console.error(`--${name} must be a non-negative integer`)
    process.exit(1)
  }
  return number
}

async function main() {
  const options = args()
  if (!options['seed-file']) {
    console.error('--seed-file is required')
    process.exit(1)
  }
  const limits = Object.fromEntries(
    Object.entries({
      maxSessions: limitOption(options['max-sessions'], 'max-sessions'),
      maxSessionsPerPeer: limitOption(
        options['max-sessions-per-peer'],
        'max-sessions-per-peer'
      ),
      maxSessionBytes: limitOption(
        options['max-session-bytes'],
        'max-session-bytes'
      ),
    }).filter(([, value]) => value !== undefined)
  )

  const dht = new DHT({
    port: options.port ? Number(options.port) : undefined,
    host: options.host,
    bootstrap: options.bootstrap ? JSON.parse(options.bootstrap) : undefined,
    // --public true: the host is known to be reachable (test topologies).
    firewalled: options.public === 'true' ? false : undefined,
  })
  const relay = createLimitedRelay(dht, limits)
  const server = dht.createServer(relay.onconnection)
  await server.listen(DHT.keyPair(loadSeed(options['seed-file'])))
  console.log(
    JSON.stringify({
      relayPublicKey: server.publicKey.toString('hex'),
      limits: { ...DEFAULT_LIMITS, ...limits },
    })
  )

  setInterval(() => {
    console.log(
      JSON.stringify({
        time: new Date().toISOString(),
        ...relay.stats,
        firewalled: dht.firewalled,
        address: dht.remoteAddress(),
      })
    )
  }, 60000).unref()

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, async () => {
      await server.close()
      await relay.close()
      await dht.destroy()
      process.exit(0)
    })
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main()
