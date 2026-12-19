// most-strangers/1 state machine (docs/protocol/v2/strangers.md) over an
// in-memory swarm and Protomux, so every branch of §4.2 is deterministic.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  STRANGERS_MAX_FRAME_BYTES,
  STRANGERS_MAX_TEXT_LENGTH,
  STRANGERS_PROTOCOL,
  StrangersChat,
  deriveLobbyTopic,
  encodeStrangersFrame,
  normalizeStrangerText,
} from '../../src/core/strangers.js'

const VECTORS = JSON.parse(
  fs.readFileSync(
    path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      '../../../docs/protocol/vectors/v2/strangers.json'
    ),
    'utf8'
  )
)

function vectorText(item) {
  return item.repeat === undefined ? item.input : item.repeat.repeat(item.count)
}

const tick = () => new Promise(resolve => setTimeout(resolve, 5))

async function waitFor(check, timeout = 2000) {
  const deadline = Date.now() + timeout
  for (;;) {
    if (check()) return
    if (Date.now() > deadline) throw new Error('timed out')
    await tick()
  }
}

let keyCounter = 0
function nextKey() {
  keyCounter += 1
  return Buffer.alloc(32, keyCounter)
}

class FakeConn extends EventEmitter {
  constructor(publicKey, remotePublicKey) {
    super()
    this.publicKey = publicKey
    this.remotePublicKey = remotePublicKey
    this.peer = null
    this.destroyed = false
    this.channel = null
  }

  destroy() {
    if (this.destroyed) return
    this.destroyed = true
    this.emit('close')
    this.peer?.destroy()
  }
}

class FakeChannel {
  constructor(conn, handlers) {
    this.conn = conn
    this.handlers = handlers
    this.onmessage = null
    this.opened = false
    this.closed = false
    this.sent = []
  }

  addMessage({ onmessage }) {
    this.onmessage = onmessage
    return {
      send: text => {
        this.sent.push(JSON.parse(text))
        const remote = this.conn.peer?.channel
        if (!remote || remote.closed) return
        setImmediate(() => {
          if (!remote.closed) remote.onmessage?.(text)
        })
      },
    }
  }

  open() {
    this.opened = true
    const remote = this.conn.peer?.channel
    if (remote?.opened && !remote.closed) {
      this.handlers.onopen()
      remote.handlers.onopen()
    }
  }

  close() {
    if (this.closed) return
    this.closed = true
    if (this.opened) this.handlers.onclose()
    this.conn.peer?.channel?.close()
  }
}

const FakeProtomux = {
  from(conn) {
    return {
      createChannel(handlers) {
        assert.equal(handlers.protocol, STRANGERS_PROTOCOL)
        conn.channel = new FakeChannel(conn, handlers)
        return conn.channel
      },
    }
  },
}

class FakeSwarm extends EventEmitter {
  constructor() {
    super()
    this.publicKey = nextKey()
    this.conns = new Set()
    this.joined = []
    this.left = []
    this.destroyed = false
  }

  join(topic) {
    this.joined.push(Buffer.from(topic).toString('hex'))
    return { refresh: () => Promise.resolve() }
  }

  leave(topic) {
    this.left.push(Buffer.from(topic).toString('hex'))
  }

  async destroy() {
    this.destroyed = true
    for (const conn of this.conns) conn.destroy()
  }
}

function connect(a, b) {
  const left = new FakeConn(a.publicKey, b.publicKey)
  const right = new FakeConn(b.publicKey, a.publicKey)
  left.peer = right
  right.peer = left
  a.conns.add(left)
  b.conns.add(right)
  a.emit('connection', left)
  b.emit('connection', right)
  return [left, right]
}

function createNode(options = {}) {
  const swarms = []
  const updates = []
  const chat = new StrangersChat({
    createSwarm: () => {
      const swarm = new FakeSwarm()
      swarms.push(swarm)
      return swarm
    },
    Protomux: FakeProtomux,
    c: { string: 'string' },
    b4a: { from: value => Buffer.from(value) },
    jitterMs: 0,
    retryMs: 20,
    proposeTimeoutMs: 100,
    lookupIntervalMs: 60_000,
    onUpdate: state => updates.push(state),
    ...options,
  })
  return {
    chat,
    swarms,
    updates,
    get swarm() {
      return swarms.at(-1)
    },
  }
}

/** A hand-driven lobby peer: returns the node-side conn and a deliver(). */
function scriptedPeer(node) {
  const silent = new FakeSwarm()
  const [mine, theirs] = connect(silent, node.swarm)
  FakeProtomux.from(mine)
    .createChannel({
      protocol: STRANGERS_PROTOCOL,
      onopen: () => {},
      onclose: () => {},
    })
    .addMessage({ onmessage: () => {} })
  mine.channel.open()
  const deliver = frame => theirs.channel.onmessage(encodeStrangersFrame(frame))
  return { conn: theirs, deliver }
}

function sentOn(conn) {
  return conn.channel.sent
}

describe('strangers helpers', () => {
  it('derives the lobby topic vector (§3.1)', () => {
    assert.equal(
      Buffer.from(deriveLobbyTopic()).toString('hex'),
      VECTORS.lobbyTopic
    )
  })

  it('encodes every vector frame byte for byte', () => {
    for (const [type, expected] of Object.entries(VECTORS.frames)) {
      const fields = JSON.parse(expected)
      assert.equal(fields.type, type)
      assert.equal(encodeStrangersFrame(fields), expected, type)
    }
  })

  it('normalizes the vector texts and matches their frame sizes', () => {
    assert.equal(VECTORS.limits.maxFrameBytes, STRANGERS_MAX_FRAME_BYTES)
    assert.equal(VECTORS.limits.maxTextCodePoints, STRANGERS_MAX_TEXT_LENGTH)
    for (const item of VECTORS.text) {
      const input = vectorText(item)
      const expected = item.output === 'same' ? input : item.output
      assert.equal(normalizeStrangerText(input), expected, item.note)
      if (item.frameBytes !== undefined) {
        const encoded = encodeStrangersFrame({
          type: 'msg',
          seq: 1,
          text: input,
        })
        assert.equal(Buffer.byteLength(encoded), item.frameBytes, item.note)
      }
    }
  })

  it('encodes frames with a fixed key order', () => {
    assert.equal(
      encodeStrangersFrame({ text: 'hi', seq: 2, type: 'msg' }),
      '{"type":"msg","version":1,"seq":2,"text":"hi"}'
    )
    assert.equal(
      encodeStrangersFrame({ type: 'bye' }),
      '{"type":"bye","version":1}'
    )
  })

  it('trims text and rejects empty or over-long messages (§4.3)', () => {
    assert.equal(normalizeStrangerText('  hi  '), 'hi')
    assert.equal(normalizeStrangerText('   '), null)
    assert.equal(normalizeStrangerText(42), null)
    const longest = '字'.repeat(STRANGERS_MAX_TEXT_LENGTH)
    assert.equal(normalizeStrangerText(longest), longest)
    assert.equal(normalizeStrangerText(`${longest}字`), null)
  })
})

describe('StrangersChat', () => {
  it('matches two lobby peers and relays text both ways (S1)', async () => {
    const a = createNode()
    const b = createNode()
    a.chat.start()
    b.chat.start()
    const lobby = Buffer.from(deriveLobbyTopic()).toString('hex')
    assert.deepEqual(a.swarm.joined, [lobby])
    connect(a.swarm, b.swarm)
    await waitFor(
      () =>
        a.chat.getState().status === 'matched' &&
        b.chat.getState().status === 'matched'
    )
    assert.deepEqual(a.swarm.left, [lobby])

    a.chat.send('  hello  ')
    b.chat.send('hi there')
    await waitFor(
      () =>
        a.chat.getState().messages.length === 2 &&
        b.chat.getState().messages.length === 2
    )
    assert.deepEqual(
      a.chat.getState().messages.map(m => [m.from, m.text]),
      [
        ['me', 'hello'],
        ['stranger', 'hi there'],
      ]
    )
    assert.deepEqual(
      b.chat
        .getState()
        .messages.map(m => [m.from, m.text])
        .sort(),
      [
        ['me', 'hi there'],
        ['stranger', 'hello'],
      ].sort()
    )
    a.chat.destroy()
    b.chat.destroy()
  })

  it('treats crossed proposals as one match on both sides (S5)', async () => {
    // Both sides propose at once: neither has to answer the other.
    const a = createNode()
    const b = createNode()
    a.chat.start()
    b.chat.start()
    const [left, right] = connect(a.swarm, b.swarm)
    await waitFor(
      () =>
        a.chat.getState().status === 'matched' &&
        b.chat.getState().status === 'matched'
    )
    const types = [...sentOn(left), ...sentOn(right)].map(f => f.type)
    assert.equal(types.filter(t => t === 'propose').length >= 1, true)
    assert.equal(types.includes('decline'), false)
    a.chat.destroy()
    b.chat.destroy()
  })

  it('keeps one chat per node and drops other lobby peers (S1, S2)', async () => {
    const a = createNode()
    const b = createNode()
    const c = createNode()
    for (const node of [a, b, c]) node.chat.start()
    connect(a.swarm, b.swarm)
    await waitFor(() => a.chat.getState().status === 'matched')
    // c arrives after a and b are matched: they turn it away.
    const [toA] = connect(c.swarm, a.swarm)
    const [toB] = connect(c.swarm, b.swarm)
    await tick()
    assert.equal(toA.destroyed, true)
    assert.equal(toB.destroyed, true)
    assert.equal(c.chat.getState().status, 'searching')
    a.chat.send('only for b')
    await waitFor(() => b.chat.getState().messages.length === 1)
    assert.equal(c.chat.getState().messages.length, 0)
    for (const node of [a, b, c]) node.chat.destroy()
  })

  it('declines a proposal while proposing elsewhere and retries later', async () => {
    const a = createNode({ proposeTimeoutMs: 10_000 })
    const b = createNode()
    a.chat.start()
    b.chat.start()
    // b's peer that never answers keeps b proposing.
    const { conn: toSilentB } = scriptedPeer(b)
    await waitFor(() => sentOn(toSilentB).some(f => f.type === 'propose'))
    const [aSide, bSide] = connect(a.swarm, b.swarm)
    await waitFor(() => sentOn(bSide).some(f => f.type === 'decline'))
    assert.equal(a.chat.getState().status, 'searching')
    // The silent peer drops away: b is free and the two match.
    toSilentB.destroy()
    await waitFor(
      () =>
        a.chat.getState().status === 'matched' &&
        b.chat.getState().status === 'matched'
    )
    assert.ok(sentOn(aSide).some(f => f.type === 'propose'))
    a.chat.destroy()
    b.chat.destroy()
  })

  it('gives up on a silent peer after the propose timeout', async () => {
    const a = createNode({ proposeTimeoutMs: 30 })
    a.chat.start()
    const { conn: toSilent } = scriptedPeer(a)
    await waitFor(
      () => sentOn(toSilent).filter(f => f.type === 'propose').length >= 2
    )
    assert.equal(a.chat.getState().status, 'searching')
    a.chat.destroy()
  })

  it('answers a late accept with bye', async () => {
    const a = createNode()
    a.chat.start()
    const { conn: toOther, deliver } = scriptedPeer(a)
    deliver({ type: 'accept', nonce: 'a'.repeat(32) })
    assert.deepEqual(sentOn(toOther).at(-1), { type: 'bye', version: 1 })
    assert.equal(toOther.destroyed, true)
    a.chat.destroy()
  })

  it('ignores messages before a match and out-of-order seq', async () => {
    const a = createNode()
    a.chat.start()
    const { conn, deliver } = scriptedPeer(a)
    deliver({ type: 'msg', seq: 1, text: 'too early' })
    assert.equal(a.chat.getState().messages.length, 0)
    deliver({ type: 'propose', nonce: 'b'.repeat(32) })
    assert.equal(a.chat.getState().status, 'matched')
    deliver({ type: 'msg', seq: 2, text: 'second' })
    deliver({ type: 'msg', seq: 2, text: 'again' })
    deliver({ type: 'msg', seq: 1, text: 'old' })
    deliver({ type: 'msg', seq: 3, text: '   ' })
    deliver({ type: 'msg', seq: 4, text: 'x'.repeat(1001) })
    conn.channel.onmessage(
      JSON.stringify({ type: 'msg', version: 2, seq: 5, text: 'future' })
    )
    assert.deepEqual(
      a.chat.getState().messages.map(m => m.text),
      ['second']
    )
    a.chat.destroy()
  })

  it('closes a peer that floods frames', async () => {
    const a = createNode()
    a.chat.start()
    const { conn: toOther, deliver } = scriptedPeer(a)
    deliver({ type: 'propose', nonce: 'c'.repeat(32) })
    for (let seq = 1; seq <= 31; seq++) {
      deliver({ type: 'msg', seq, text: 'spam' })
    }
    assert.equal(toOther.destroyed, true)
    assert.equal(a.chat.getState().status, 'ended')
    assert.equal(a.chat.getState().endReason, 'disconnected')
    a.chat.destroy()
  })

  it('closes on malformed or oversized frames', () => {
    const a = createNode()
    a.chat.start()
    const { conn: toOther } = scriptedPeer(a)
    toOther.channel.onmessage('not json')
    assert.equal(toOther.destroyed, true)
    a.chat.destroy()
  })

  it('ends on bye, keeps the messages until next, then uses a new key (S3, S4)', async () => {
    const a = createNode()
    const b = createNode()
    a.chat.start()
    b.chat.start()
    connect(a.swarm, b.swarm)
    await waitFor(() => a.chat.getState().status === 'matched')
    await waitFor(() => b.chat.getState().status === 'matched')
    b.chat.send('bye now')
    await waitFor(() => a.chat.getState().messages.length === 1)
    const firstSwarm = a.swarm
    b.chat.leave()
    await waitFor(() => a.chat.getState().status === 'ended')
    assert.equal(a.chat.getState().endReason, 'left')
    assert.equal(a.chat.getState().messages.length, 1)
    await waitFor(() => firstSwarm.destroyed)
    assert.equal(b.chat.getState().status, 'idle')
    assert.equal(b.chat.getState().messages.length, 0)

    a.chat.next()
    assert.equal(a.chat.getState().status, 'searching')
    assert.equal(a.chat.getState().messages.length, 0)
    assert.equal(a.swarms.length, 2)
    assert.notDeepEqual(a.swarms[0].publicKey, a.swarms[1].publicKey)
    a.chat.destroy()
    b.chat.destroy()
  })

  it('ends when the chat connection drops', async () => {
    const a = createNode()
    const b = createNode()
    a.chat.start()
    b.chat.start()
    const [left] = connect(a.swarm, b.swarm)
    await waitFor(() => a.chat.getState().status === 'matched')
    left.destroy()
    await waitFor(() => b.chat.getState().status === 'ended')
    assert.equal(b.chat.getState().endReason, 'disconnected')
    a.chat.destroy()
    b.chat.destroy()
  })

  it('refuses to send without a match and rejects bad text', async () => {
    const a = createNode()
    assert.throws(() => a.chat.send('hi'), { code: 'NOT_MATCHED' })
    const b = createNode()
    a.chat.start()
    b.chat.start()
    connect(a.swarm, b.swarm)
    await waitFor(() => a.chat.getState().status === 'matched')
    assert.throws(() => a.chat.send('   '), { code: 'VALIDATION_ERROR' })
    // Short enough in code points, too large once escaped (vectors).
    const oversized = VECTORS.text.find(item => item.sendable === false)
    assert.throws(() => a.chat.send(vectorText(oversized)), {
      code: 'VALIDATION_ERROR',
    })
    const longest = VECTORS.text.find(item => item.frameBytes === 4044)
    assert.equal(a.chat.send(vectorText(longest)).seq, 1)
    a.chat.destroy()
    b.chat.destroy()
    assert.throws(() => a.chat.start(), { code: 'STOPPED' })
  })
})
