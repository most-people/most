import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import createTestnet from 'hyperdht/testnet.js'
import { createLimitedRelay, DEFAULT_LIMITS } from './blind-relay.js'

const require = createRequire(import.meta.url)
const DHT = createRequire(require.resolve('hyperswarm'))('hyperdht')

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

async function waitFor(check, timeout = 10000) {
  const end = Date.now() + timeout
  while (!check()) {
    if (Date.now() > end) throw new Error('timed out')
    await sleep(50)
  }
}

async function setup(t, limits) {
  const testnet = await createTestnet(3)
  const relayDht = new DHT({ bootstrap: testnet.bootstrap })
  const relay = createLimitedRelay(relayDht, limits)
  const relayServer = relayDht.createServer(relay.onconnection)
  await relayServer.listen()
  const nodes = []
  t.after(async () => {
    for (const node of nodes) await node.destroy()
    await relayServer.close()
    await relay.close()
    await relayDht.destroy()
    await testnet.destroy()
  })
  const node = () => {
    const dht = new DHT({ bootstrap: testnet.bootstrap })
    nodes.push(dht)
    return dht
  }
  // An echo server reachable only through the relay.
  async function echoServer() {
    const server = node().createServer(
      {
        shareLocalAddress: false,
        holepunch: false,
        relayThrough: relayServer.publicKey,
      },
      socket => {
        socket.on('error', () => {})
        socket.on('data', data => socket.write(data))
      }
    )
    await server.listen()
    return server
  }
  function connect(dht, server) {
    const socket = dht.connect(server.publicKey, {
      localConnection: false,
      holepunch: false,
      relayThrough: relayServer.publicKey,
    })
    socket.on('error', () => {})
    return socket
  }
  return { relay, relayServer, node, echoServer, connect }
}

test('blind relay defaults allow the largest default file', () => {
  assert.equal(DEFAULT_LIMITS.maxSessionBytes, 10 * 1024 * 1024 * 1024)
  assert.equal(DEFAULT_LIMITS.maxSessions, 256)
  assert.equal(DEFAULT_LIMITS.maxSessionsPerPeer, 16)
})

test('blind relay closes a session past its byte limit', async t => {
  const { relay, node, echoServer, connect } = await setup(t, {
    maxSessionBytes: 256 * 1024,
  })
  const server = await echoServer()
  const socket = connect(node(), server)
  await new Promise(resolve => socket.once('open', resolve))
  assert.equal(socket.mostPath, 'relay')

  let echoed = 0
  socket.on('data', data => {
    echoed += data.length
  })
  socket.write(Buffer.alloc(64 * 1024))
  await waitFor(() => echoed === 64 * 1024)
  await sleep(1500)
  assert.equal(relay.stats.closedBytes, 0, 'under the limit stays open')

  for (let i = 0; i < 8; i += 1) socket.write(Buffer.alloc(64 * 1024))
  await waitFor(() => relay.stats.closedBytes > 0)
  // Both sides' sessions carry the same pair and are closed at the relay;
  // the peers notice only when their relayed stream times out.
  await waitFor(() => relay.stats.open === 0)
})

test('blind relay rejects sessions over the per-peer and total limits', async t => {
  const { relay, relayServer, node } = await setup(t, {
    maxSessions: 3,
    maxSessionsPerPeer: 2,
  })
  const open = socket =>
    new Promise(resolve => {
      socket.on('error', () => {})
      socket.once('open', () => resolve(true))
      socket.once('close', () => resolve(false))
    })
  // Raw sessions to the relay: the relay accepts the handshake, then drops
  // sockets over a limit on arrival.
  const a = node()
  const first = a.connect(relayServer.publicKey)
  const second = a.connect(relayServer.publicKey)
  await Promise.all([open(first), open(second)])
  await waitFor(() => relay.stats.open === 2)

  const third = a.connect(relayServer.publicKey)
  const thirdClosed = new Promise(resolve => third.once('close', resolve))
  third.on('error', () => {})
  await thirdClosed
  assert.equal(relay.stats.rejectedPerPeer, 1)

  const b = node()
  const fourth = b.connect(relayServer.publicKey)
  await open(fourth)
  await waitFor(() => relay.stats.open === 3)

  const c = node()
  const fifth = c.connect(relayServer.publicKey)
  const fifthClosed = new Promise(resolve => fifth.once('close', resolve))
  fifth.on('error', () => {})
  await fifthClosed
  assert.equal(relay.stats.rejectedTotal, 1)

  first.destroy()
  await waitFor(() => relay.stats.open === 2)
  const sixth = c.connect(relayServer.publicKey)
  assert.equal(await open(sixth), true)
  await waitFor(() => relay.stats.open === 3)
  assert.equal(relay.stats.rejectedTotal, 1)
})
