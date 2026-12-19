// Device pairing, most-pair/1 (docs/protocol/v2/connection.md §4).
import { EventEmitter } from 'node:events'
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import NoiseSecretStream from '@hyperswarm/secret-stream'
import b4a from 'b4a'
import c from 'compact-encoding'
import Protomux from 'protomux'
import {
  DevicePairing,
  PAIR_PROTOCOL,
  derivePairKey,
  derivePairTopic,
  encodePairFrame,
  generatePairCode,
  pairProof,
} from '../../src/core/devicePairing.js'
import { parseMostLink } from '../../src/core/mostLink.js'

const VECTORS = JSON.parse(
  fs.readFileSync(
    path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      '../../../docs/protocol/vectors/v2/pairing.json'
    ),
    'utf8'
  )
)
const LINK = JSON.parse(VECTORS.frames['file-offer']).link

const tick = (ms = 10) => new Promise(resolve => setTimeout(resolve, ms))

async function waitFor(check, timeout = 3000) {
  const deadline = Date.now() + timeout
  while (!check()) {
    if (Date.now() > deadline) throw new Error('timed out')
    await tick(5)
  }
}

function parseLink(link) {
  const parsed = parseMostLink(link)
  return parsed.errorCode ? null : parsed
}

function fakeSwarm(stream) {
  return {
    keyPair: { publicKey: stream.publicKey },
    joined: [],
    left: [],
    dialed: [],
    undialed: [],
    join(topic) {
      this.joined.push(b4a.toString(topic, 'hex'))
      return { refresh: async () => {}, flushed: async () => true }
    },
    leave(topic) {
      this.left.push(b4a.toString(topic, 'hex'))
    },
    joinPeer(key) {
      this.dialed.push(b4a.toString(key, 'hex'))
    },
    leavePeer(key) {
      this.undialed.push(b4a.toString(key, 'hex'))
    },
  }
}

/** A swarm PeerInfo that found the peer on the given topics. */
function peerInfo(...topics) {
  const info = new EventEmitter()
  info.topics = topics
  return info
}

function topicInfo(code) {
  return peerInfo(derivePairTopic(code))
}

function createNode(stream, state = null) {
  const node = { saved: state, updates: 0 }
  node.swarm = fakeSwarm(stream)
  node.pairing = new DevicePairing({
    swarm: node.swarm,
    Protomux,
    c,
    b4a,
    parseLink,
    load: () => node.saved,
    save: value => {
      node.saved = value
    },
    onUpdate: () => {
      node.updates += 1
    },
  })
  node.pairing.start()
  return node
}

async function connect() {
  const a = new NoiseSecretStream(true)
  const b = new NoiseSecretStream(false)
  a.rawStream.pipe(b.rawStream).pipe(a.rawStream)
  await Promise.all([a.opened, b.opened])
  return [a, b]
}

async function pairedNodes() {
  const [hostStream, joinStream] = await connect()
  const host = createNode(hostStream)
  const join = createNode(joinStream)
  const session = host.pairing.startSession({ role: 'host' })
  join.pairing.startSession({ role: 'join', code: session.code })
  host.pairing.attach(hostStream)
  join.pairing.attach(joinStream, topicInfo(session.code))
  await waitFor(
    () =>
      host.pairing.getState().session.status === 'success' &&
      join.pairing.getState().session.status === 'success'
  )
  return { host, join, hostStream, joinStream }
}

describe('device pairing vectors', () => {
  it('derives the topic, key and proofs', () => {
    const join = b4a.from(VECTORS.joinPublicKey, 'hex')
    const host = b4a.from(VECTORS.hostPublicKey, 'hex')
    assert.equal(
      b4a.toString(derivePairTopic(VECTORS.code), 'hex'),
      VECTORS.topic
    )
    const key = derivePairKey(VECTORS.code)
    assert.equal(b4a.toString(key, 'hex'), VECTORS.key)
    assert.equal(
      encodePairFrame({
        type: 'pair-request',
        proof: pairProof(key, 'pair-request', join, host),
      }),
      VECTORS.frames['pair-request']
    )
    assert.equal(
      encodePairFrame({
        type: 'pair-accept',
        proof: pairProof(key, 'pair-accept', host, join),
      }),
      VECTORS.frames['pair-accept']
    )
    for (const type of ['pair-ping', 'pair-pong', 'file-offer', 'unpair']) {
      const frame = JSON.parse(VECTORS.frames[type])
      assert.equal(encodePairFrame(frame), VECTORS.frames[type])
    }
  })

  it('draws six-digit codes', () => {
    assert.equal(
      generatePairCode(() => b4a.from([0, 0, 0, 7])),
      '000007'
    )
    // 0xFFFFFFFF is above the rejection limit, so the next draw is used.
    let calls = 0
    const code = generatePairCode(() =>
      calls++ === 0 ? b4a.from([255, 255, 255, 255]) : b4a.from([0, 15, 66, 64])
    )
    assert.equal(code, '000000')
  })
})

describe('device pairing', () => {
  it('pairs two devices with the code and keeps them paired', async () => {
    const { host, join, hostStream, joinStream } = await pairedNodes()
    const hostKey = b4a.toString(hostStream.publicKey, 'hex')
    const joinKey = b4a.toString(joinStream.publicKey, 'hex')

    assert.deepEqual(
      host.saved.devices.map(device => device.publicKey),
      [joinKey]
    )
    assert.deepEqual(
      join.saved.devices.map(device => device.publicKey),
      [hostKey]
    )
    assert.equal(join.pairing.getState().session.remotePublicKey, hostKey)
    assert.equal(host.pairing.getState().devices[0].online, true)
    assert.ok(host.swarm.dialed.includes(joinKey))
    assert.ok(join.swarm.dialed.includes(hostKey))
    const topic = b4a.toString(
      derivePairTopic(host.pairing.getState().session.code),
      'hex'
    )
    assert.deepEqual(host.swarm.joined, [topic])
    assert.deepEqual(host.swarm.left, [topic])

    // After a restart the list is loaded and every device is dialled again.
    const restarted = createNode(hostStream, host.saved)
    assert.deepEqual(restarted.swarm.dialed, [joinKey])
    assert.equal(restarted.pairing.getState().devices[0].online, false)
    host.pairing.destroy()
    join.pairing.destroy()
  })

  it('does not pair with a wrong code', async () => {
    const [hostStream, joinStream] = await connect()
    const host = createNode(hostStream)
    const join = createNode(joinStream)
    const { code } = host.pairing.startSession({ role: 'host' })
    const wrong = String((Number(code) + 1) % 1000000).padStart(6, '0')
    join.pairing.startSession({ role: 'join', code: wrong })
    host.pairing.attach(hostStream)
    join.pairing.attach(joinStream, topicInfo(wrong))
    await tick(100)
    assert.equal(host.pairing.getState().session.status, 'waiting')
    assert.equal(join.pairing.getState().session.status, 'waiting')
    assert.equal(host.saved, null)
    assert.equal(join.saved, null)
    host.pairing.destroy()
    join.pairing.destroy()
  })

  it('pairs one device per code', async () => {
    const { host } = await pairedNodes()
    const session = host.pairing.getState().session
    // A second device with the used code is ignored.
    const [hostStream, otherStream] = await connect()
    const other = createNode(otherStream)
    other.pairing.startSession({ role: 'join', code: session.code })
    host.pairing.attach(hostStream)
    other.pairing.attach(otherStream, topicInfo(session.code))
    await tick(100)
    assert.equal(other.pairing.getState().session.status, 'waiting')
    assert.equal(host.pairing.getState().devices.length, 1)
    host.pairing.destroy()
    other.pairing.destroy()
  })

  it('pings, offers files and unpairs', async () => {
    const { host, join, hostStream, joinStream } = await pairedNodes()
    const hostKey = b4a.toString(hostStream.publicKey, 'hex')
    const joinKey = b4a.toString(joinStream.publicKey, 'hex')

    const rtt = await join.pairing.ping(hostKey)
    assert.ok(rtt >= 0)

    const { id } = host.pairing.sendOffer(joinKey, { link: LINK, size: 5 })
    await waitFor(() => join.pairing.getState().offers.length === 1)
    const offer = join.pairing.getState().offers[0]
    assert.equal(offer.id, id)
    assert.equal(offer.from, hostKey)
    assert.equal(offer.link, LINK)
    assert.equal(offer.fileName, 'hello.txt')
    assert.equal(offer.size, 5)
    join.pairing.dismissOffer(id)
    assert.equal(join.pairing.getState().offers.length, 0)

    assert.throws(
      () => host.pairing.sendOffer(joinKey, { link: 'https://x', size: 1 }),
      /Invalid most:\/\/ link/
    )

    host.pairing.unpair(joinKey)
    await waitFor(() => join.pairing.getState().devices.length === 0)
    assert.deepEqual(host.saved.devices, [])
    assert.deepEqual(join.saved.devices, [])
    assert.ok(join.swarm.undialed.includes(hostKey))
    assert.throws(() => host.pairing.ping(joinKey), /not paired/)
    host.pairing.destroy()
    join.pairing.destroy()
  })

  it('sends the pair request only to peers found on the pair topic', async () => {
    const [hostStream, joinStream] = await connect()
    const host = createNode(hostStream)
    const join = createNode(joinStream)
    const { code } = host.pairing.startSession({ role: 'host' })
    join.pairing.startSession({ role: 'join', code })
    // A peer met on another topic, for example a file seed, gets no proof.
    const info = peerInfo(b4a.alloc(32, 7))
    host.pairing.attach(hostStream)
    join.pairing.attach(joinStream, info)
    await tick(100)
    assert.equal(host.pairing.getState().session.status, 'waiting')
    assert.equal(join.pairing.getState().session.status, 'waiting')
    // Once the swarm finds the same peer on the pair topic, join asks.
    const topic = derivePairTopic(code)
    info.topics.push(topic)
    info.emit('topic', topic)
    await waitFor(
      () =>
        host.pairing.getState().session.status === 'success' &&
        join.pairing.getState().session.status === 'success'
    )
    host.pairing.destroy()
    join.pairing.destroy()
  })

  it('starts unpaired when the paired list cannot be read', async () => {
    const [stream] = await connect()
    const errors = []
    const pairing = new DevicePairing({
      swarm: fakeSwarm(stream),
      Protomux,
      c,
      b4a,
      parseLink,
      load: () => {
        throw new Error('bad json')
      },
      onLoadError: err => errors.push(err.message),
    })
    pairing.start()
    assert.deepEqual(pairing.getState().devices, [])
    assert.deepEqual(errors, ['bad json'])
    pairing.destroy()
  })

  it('ignores frames from devices that are not paired', async () => {
    const [aStream, bStream] = await connect()
    const node = createNode(aStream)
    node.pairing.attach(aStream)
    const mux = Protomux.from(bStream)
    const channel = mux.createChannel({ protocol: PAIR_PROTOCOL })
    const message = channel.addMessage({ encoding: c.string })
    channel.open()
    await waitFor(() => channel.opened)
    message.send(JSON.parse(JSON.stringify(VECTORS.frames['file-offer'])))
    message.send(VECTORS.frames.unpair)
    await tick(50)
    assert.equal(node.pairing.getState().offers.length, 0)
    node.pairing.destroy()
  })

  it('closes the channel after repeated wrong pair requests', async () => {
    const [aStream, bStream] = await connect()
    const node = createNode(aStream)
    node.pairing.startSession({ role: 'host' })
    node.pairing.attach(aStream)
    const mux = Protomux.from(bStream)
    let closed = false
    const channel = mux.createChannel({
      protocol: PAIR_PROTOCOL,
      onclose: () => {
        closed = true
      },
    })
    const message = channel.addMessage({ encoding: c.string })
    channel.open()
    await waitFor(() => channel.opened)
    for (let i = 0; i < 3; i++) message.send(VECTORS.frames['pair-request'])
    await waitFor(() => closed)
    assert.equal(node.pairing.getState().session.status, 'waiting')
    node.pairing.destroy()
  })

  it('expires the host code', async () => {
    const [hostStream] = await connect()
    const node = { saved: null }
    const swarm = fakeSwarm(hostStream)
    const pairing = new DevicePairing({
      swarm,
      Protomux,
      c,
      b4a,
      parseLink,
      codeTtlMs: 20,
    })
    pairing.startSession({ role: 'host' })
    await waitFor(() => pairing.getState().session.status === 'expired')
    assert.equal(pairing.getState().session.errorCode, 'EXPIRED')
    assert.equal(swarm.left.length, 1)
    assert.equal(node.saved, null)
    pairing.destroy()
  })
})
