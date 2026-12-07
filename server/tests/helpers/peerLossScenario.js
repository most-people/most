// Scenario for "a channel that loses its peers looks its topics up again"
// (docs/protocol/v2/discovery.md §4): node B's channel connections were all
// opened by A, so Hyperswarm on B never redials them; after B has been in the
// channel past its join-time re-lookups, B drops them while A cannot dial.
// Found on a real phone switching from cellular to Wi-Fi, 2026-12-07.
// `createB(dataPath, bootstrap)` returns { node, join(), contents() }.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import b4a from 'b4a'
import createTestnet from 'hyperdht/testnet.js'
import { MostBoxEngine } from '../../src/index.js'
import { sendTestMessage } from './signedMessage.js'

const dhtRequire = createRequire(
  createRequire(import.meta.url).resolve('hyperswarm')
)
const DHT = dhtRequire('hyperdht')
const Server = createRequire(dhtRequire.resolve('hyperdht'))('./lib/server.js')
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const hex = key => b4a.toString(key, 'hex')

export const CHANNEL = 'peer-loss-room'

export async function runPeerLossScenario(t, createB) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-peer-loss-'))
  const testnet = await createTestnet(3)
  const original = {
    connect: DHT.prototype.connect,
    announce: DHT.prototype.announce,
    lookup: DHT.prototype.lookup,
    listen: Server.prototype.listen,
    onconnection: Server.prototype.onconnection,
  }
  const nodes = []
  t.after(async () => {
    Object.assign(DHT.prototype, {
      connect: original.connect,
      announce: original.announce,
      lookup: original.lookup,
    })
    Server.prototype.listen = original.listen
    Server.prototype.onconnection = original.onconnection
    await Promise.allSettled(nodes.map(node => node.stop()))
    await testnet.destroy()
    fs.rmSync(directory, { recursive: true, force: true })
  })

  // Which swarm keys belong to which node, and every socket by its ends.
  let listening = null
  const keysOf = { a: new Set(), b: new Set() }
  const dhtsOf = { a: new Set(), b: new Set() }
  const sockets = []
  Server.prototype.listen = function (keyPair, ...rest) {
    if (listening) {
      keysOf[listening].add(hex(keyPair.publicKey))
      dhtsOf[listening].add(this.dht)
    }
    return original.listen.call(this, keyPair, ...rest)
  }
  Server.prototype.onconnection = function (socket) {
    sockets.push({ socket, local: hex(this.publicKey) })
    return original.onconnection.call(this, socket)
  }
  // Phase 1: B's queries find nobody, so only A dials and B never tries
  // A (no retry state). Phase 2: A's dials fail.
  let blindB = true
  let blockA = false
  for (const method of ['announce', 'lookup']) {
    DHT.prototype[method] = function (...args) {
      const query = original[method].apply(this, args)
      if (!blindB || !dhtsOf.b.has(this)) return query
      return {
        get closestNodes() {
          return query.closestNodes
        },
        destroy: () => query.destroy(),
        async *[Symbol.asyncIterator]() {
          for await (const data of query) yield { ...data, peers: [] }
        },
      }
    }
  }
  DHT.prototype.connect = function (remotePublicKey, opts = {}) {
    const caller = opts.keyPair ? hex(opts.keyPair.publicKey) : ''
    const socket = original.connect.call(this, remotePublicKey, opts)
    if (blockA && keysOf.a.has(caller)) {
      queueMicrotask(() => socket.destroy(new Error('blocked by test')))
    }
    return socket
  }

  listening = 'a'
  const a = new MostBoxEngine({
    dataPath: path.join(directory, 'a'),
    bootstrap: testnet.bootstrap,
  })
  await a.start()
  nodes.push(a)
  await a.createChannel(CHANNEL, 'public')
  await sleep(1000)
  listening = 'b'
  const b = createB(path.join(directory, 'b'), testnet.bootstrap)
  await b.node.start()
  nodes.push(b.node)
  await b.join()
  const bJoinedAt = Date.now()
  await sleep(1000)
  listening = null

  // Every connection between them is A's, inbound on B.
  await sendTestMessage(a, CHANNEL, 'before the drop')
  let deadline = Date.now() + 30000
  const hasOnB = async content => (await b.contents()).includes(content)
  while (!(await hasOnB('before the drop')) && Date.now() < deadline) {
    await sleep(250)
  }
  assert.ok(await hasOnB('before the drop'), 'b never connected')

  // Let B's re-lookups after joining (up to 60 s) run out, as on a phone
  // that has been in the channel for a while.
  await sleep(Math.max(0, bJoinedAt + 62000 - Date.now()))
  // Now A cannot dial, and B drops what it has with A.
  blockA = true
  blindB = false
  for (const { socket, local } of sockets) {
    if (keysOf.b.has(local)) socket.destroy()
  }
  await sleep(500)
  await sendTestMessage(a, CHANNEL, 'after the drop')
  const droppedAt = Date.now()
  deadline = droppedAt + 20000
  while (!(await hasOnB('after the drop')) && Date.now() < deadline) {
    await sleep(250)
  }
  assert.ok(
    await hasOnB('after the drop'),
    `b did not reconnect within ${Date.now() - droppedAt} ms`
  )
}
