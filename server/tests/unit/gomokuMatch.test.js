// most-gomoku/1 state machine (docs/protocol/v2/gomoku.md) over an
// in-memory swarm and Protomux, so every branch of §4.2 is deterministic.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  GOMOKU_MAX_FRAME_BYTES,
  GOMOKU_MAX_TEXT_LENGTH,
  GOMOKU_PROTOCOL,
  GOMOKU_RATE_MAX_FRAMES,
  GOMOKU_RATE_WINDOW_MS,
  GOMOKU_SEND_MAX_FRAMES,
  GomokuMatch,
  createSeedDraw,
  deriveGameSeed,
  deriveGameSetup,
  deriveLobbyTopic,
  encodeGomokuFrame,
  normalizeGomokuText,
} from '../../src/core/gomokuMatch.js'
import { BLACK, BLOCKED, EMPTY } from '../../src/core/gomoku.js'

const VECTORS = JSON.parse(
  fs.readFileSync(
    path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      '../../../docs/protocol/vectors/v2/gomoku.json'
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
        assert.equal(handlers.protocol, GOMOKU_PROTOCOL)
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
    this.keyPair = { publicKey: this.publicKey }
    this.withdrawn = []
    this.dht = {
      unannounce: async (topic, keyPair) => {
        assert.equal(this.destroyed, false)
        assert.equal(keyPair, this.keyPair)
        this.withdrawn.push(Buffer.from(topic).toString('hex'))
      },
    }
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
  const match = new GomokuMatch({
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
    fastLookupMs: 60_000,
    lookupIntervalMs: 60_000,
    onUpdate: state => updates.push(state),
    ...options,
  })
  return {
    match,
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
      protocol: GOMOKU_PROTOCOL,
      onopen: () => {},
      onclose: () => {},
    })
    .addMessage({ onmessage: () => {} })
  mine.channel.open()
  const deliver = frame => theirs.channel.onmessage(encodeGomokuFrame(frame))
  return { conn: theirs, deliver }
}

function sentOn(conn) {
  return conn.channel.sent
}

describe('gomoku match helpers', () => {
  it('derives the lobby topic shared by every mode (§3.1)', () => {
    assert.equal(
      Buffer.from(deriveLobbyTopic()).toString('hex'),
      VECTORS.lobbyTopic
    )
  })

  it('encodes every vector frame byte for byte', () => {
    for (const [type, expected] of Object.entries(VECTORS.frames)) {
      const fields = JSON.parse(expected)
      assert.equal(fields.type, type)
      assert.equal(encodeGomokuFrame(fields), expected, type)
    }
  })

  it('normalizes the vector texts and matches their frame sizes', () => {
    assert.equal(VECTORS.limits.maxFrameBytes, GOMOKU_MAX_FRAME_BYTES)
    assert.equal(VECTORS.limits.maxTextCodePoints, GOMOKU_MAX_TEXT_LENGTH)
    for (const item of VECTORS.text) {
      const input = vectorText(item)
      const expected = item.output === 'same' ? input : item.output
      assert.equal(normalizeGomokuText(input), expected, item.note)
      if (item.frameBytes !== undefined) {
        const encoded = encodeGomokuFrame({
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
      encodeGomokuFrame({ text: 'hi', seq: 2, type: 'msg' }),
      '{"type":"msg","version":1,"seq":2,"text":"hi"}'
    )
    assert.equal(
      encodeGomokuFrame({ type: 'bye' }),
      '{"type":"bye","version":1}'
    )
  })

  it('trims text and rejects empty or over-long messages (§4.3)', () => {
    assert.equal(normalizeGomokuText('  hi  '), 'hi')
    assert.equal(normalizeGomokuText('   '), null)
    assert.equal(normalizeGomokuText(42), null)
    const longest = '字'.repeat(GOMOKU_MAX_TEXT_LENGTH)
    assert.equal(normalizeGomokuText(longest), longest)
    assert.equal(normalizeGomokuText(`${longest}字`), null)
  })
})

describe('GomokuMatch lobby and chat', () => {
  it('matches two lobby peers and relays text both ways (S1)', async () => {
    const a = createNode()
    const b = createNode()
    a.match.start()
    b.match.start()
    const lobby = Buffer.from(deriveLobbyTopic()).toString('hex')
    assert.deepEqual(a.swarm.joined, [lobby])
    connect(a.swarm, b.swarm)
    await waitFor(
      () =>
        a.match.getState().status === 'matched' &&
        b.match.getState().status === 'matched'
    )
    assert.deepEqual(a.swarm.left, [lobby])

    a.match.send('  hello  ')
    b.match.send('hi there')
    await waitFor(
      () =>
        a.match.getState().messages.length === 2 &&
        b.match.getState().messages.length === 2
    )
    assert.deepEqual(
      a.match.getState().messages.map(m => [m.from, m.text]),
      [
        ['me', 'hello'],
        ['opponent', 'hi there'],
      ]
    )
    assert.deepEqual(
      b.match
        .getState()
        .messages.map(m => [m.from, m.text])
        .sort(),
      [
        ['me', 'hi there'],
        ['opponent', 'hello'],
      ].sort()
    )
    a.match.destroy()
    b.match.destroy()
  })

  it('treats crossed proposals as one match on both sides (S5)', async () => {
    // Both sides propose at once: neither has to answer the other.
    const a = createNode()
    const b = createNode()
    a.match.start()
    b.match.start()
    const [left, right] = connect(a.swarm, b.swarm)
    await waitFor(
      () =>
        a.match.getState().status === 'matched' &&
        b.match.getState().status === 'matched'
    )
    const types = [...sentOn(left), ...sentOn(right)].map(f => f.type)
    assert.equal(types.filter(t => t === 'propose').length >= 1, true)
    assert.equal(types.includes('decline'), false)
    a.match.destroy()
    b.match.destroy()
  })

  it('keeps one chat per node and drops other lobby peers (S1, S2)', async () => {
    const a = createNode()
    const b = createNode()
    const c = createNode()
    for (const node of [a, b, c]) node.match.start()
    connect(a.swarm, b.swarm)
    await waitFor(() => a.match.getState().status === 'matched')
    // c arrives after a and b are matched: they turn it away.
    const [toA] = connect(c.swarm, a.swarm)
    const [toB] = connect(c.swarm, b.swarm)
    await tick()
    assert.equal(toA.destroyed, true)
    assert.equal(toB.destroyed, true)
    assert.equal(c.match.getState().status, 'searching')
    a.match.send('only for b')
    await waitFor(() => b.match.getState().messages.length === 1)
    assert.equal(c.match.getState().messages.length, 0)
    for (const node of [a, b, c]) node.match.destroy()
  })

  it('declines a proposal while proposing elsewhere and retries later', async () => {
    const a = createNode({ proposeTimeoutMs: 10_000 })
    const b = createNode()
    a.match.start()
    b.match.start()
    // b's peer that never answers keeps b proposing.
    const { conn: toSilentB } = scriptedPeer(b)
    await waitFor(() => sentOn(toSilentB).some(f => f.type === 'propose'))
    const [aSide, bSide] = connect(a.swarm, b.swarm)
    await waitFor(() => sentOn(bSide).some(f => f.type === 'decline'))
    assert.equal(a.match.getState().status, 'searching')
    // The silent peer drops away: b is free and the two match.
    toSilentB.destroy()
    await waitFor(
      () =>
        a.match.getState().status === 'matched' &&
        b.match.getState().status === 'matched'
    )
    assert.ok(sentOn(aSide).some(f => f.type === 'propose'))
    a.match.destroy()
    b.match.destroy()
  })

  it('looks up quickly at first, then slows down, and stops on a match (§3)', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const a = createNode({
      fastLookupMs: 1500,
      fastLookupWindowMs: 3000,
      lookupIntervalMs: 5000,
    })
    let lookups = 0
    const join = FakeSwarm.prototype.join
    t.mock.method(FakeSwarm.prototype, 'join', function (topic) {
      join.call(this, topic)
      return {
        // freshLookup refreshes twice; count each call once.
        refresh: () => {
          lookups += 0.5
          return Promise.resolve()
        },
      }
    })
    const pass = async ms => {
      t.mock.timers.tick(ms)
      await new Promise(resolve => setImmediate(resolve))
    }
    a.match.start()
    await pass(1500)
    assert.equal(lookups, 1)
    await pass(1500)
    assert.equal(lookups, 2)
    await pass(4999)
    assert.equal(lookups, 2)
    await pass(1)
    assert.equal(lookups, 3)
    const { deliver } = scriptedPeer(a)
    deliver({ type: 'propose', nonce: 'a'.repeat(32), mode: 'normal' })
    assert.equal(a.match.getState().status, 'matched')
    await pass(20_000)
    assert.equal(lookups, 3)
    a.match.destroy()
  })

  it('withdraws its announcement once, on a match or when leaving (§3)', async () => {
    const lobby = Buffer.from(deriveLobbyTopic()).toString('hex')
    const { a, b } = await matchedPair()
    await waitFor(() => a.swarm.withdrawn.length === 1)
    assert.deepEqual(a.swarm.withdrawn, [lobby])
    assert.equal(a.swarm.destroyed, false)
    const swarm = a.swarm
    a.match.leave()
    await waitFor(() => swarm.destroyed)
    assert.equal(swarm.withdrawn.length, 1)
    b.match.destroy()

    // Leaving while still searching: withdrawn before the swarm goes.
    const c = createNode()
    c.match.start()
    c.match.leave()
    await waitFor(() => c.swarm.destroyed)
    assert.deepEqual(c.swarm.withdrawn, [lobby])
  })

  it('gives up on a silent peer after the propose timeout', async () => {
    const a = createNode({ proposeTimeoutMs: 30 })
    a.match.start()
    const { conn: toSilent } = scriptedPeer(a)
    await waitFor(
      () => sentOn(toSilent).filter(f => f.type === 'propose').length >= 2
    )
    assert.equal(a.match.getState().status, 'searching')
    a.match.destroy()
  })

  it('answers a late accept with bye', async () => {
    const a = createNode()
    a.match.start()
    const { conn: toOther, deliver } = scriptedPeer(a)
    deliver({ type: 'accept', nonce: 'a'.repeat(32) })
    assert.deepEqual(sentOn(toOther).at(-1), { type: 'bye', version: 1 })
    assert.equal(toOther.destroyed, true)
    a.match.destroy()
  })

  it('ignores messages before a match and out-of-order seq', async () => {
    const a = createNode()
    a.match.start()
    const { conn, deliver } = scriptedPeer(a)
    deliver({ type: 'msg', seq: 1, text: 'too early' })
    assert.equal(a.match.getState().messages.length, 0)
    deliver({ type: 'propose', nonce: 'b'.repeat(32), mode: 'normal' })
    assert.equal(a.match.getState().status, 'matched')
    deliver({ type: 'msg', seq: 2, text: 'second' })
    deliver({ type: 'msg', seq: 2, text: 'again' })
    deliver({ type: 'msg', seq: 1, text: 'old' })
    deliver({ type: 'msg', seq: 3, text: '   ' })
    deliver({ type: 'msg', seq: 4, text: 'x'.repeat(1001) })
    conn.channel.onmessage(
      JSON.stringify({ type: 'msg', version: 2, seq: 5, text: 'future' })
    )
    assert.deepEqual(
      a.match.getState().messages.map(m => m.text),
      ['second']
    )
    a.match.destroy()
  })

  it('closes a peer that floods frames', async () => {
    const a = createNode()
    a.match.start()
    const { conn: toOther, deliver } = scriptedPeer(a)
    deliver({ type: 'propose', nonce: 'c'.repeat(32), mode: 'normal' })
    for (let seq = 1; seq <= 31; seq++) {
      deliver({ type: 'msg', seq, text: 'spam' })
    }
    assert.equal(toOther.destroyed, true)
    assert.equal(a.match.getState().status, 'ended')
    assert.equal(a.match.getState().endReason, 'disconnected')
    a.match.destroy()
  })

  it('throttles its own frames below the peer rate limit (§4.4)', async () => {
    let clock = 1_000_000
    const now = () => clock
    const a = createNode({ now })
    const b = createNode({ now })
    a.match.start()
    b.match.start()
    connect(a.swarm, b.swarm)
    await waitFor(
      () =>
        a.match.getState().status === 'matched' &&
        b.match.getState().status === 'matched'
    )
    for (let i = 1; i <= GOMOKU_SEND_MAX_FRAMES; i++) {
      assert.equal(a.match.send(`gg ${i}`).seq, i)
    }
    assert.throws(() => a.match.send('one too many'), {
      code: 'RATE_LIMITED',
    })
    assert.ok(GOMOKU_SEND_MAX_FRAMES < GOMOKU_RATE_MAX_FRAMES)
    await waitFor(
      () => b.match.getState().messages.length === GOMOKU_SEND_MAX_FRAMES
    )
    assert.equal(b.match.getState().status, 'matched')
    // The refused message used no seq; the window frees up with time.
    clock += GOMOKU_RATE_WINDOW_MS + 1
    assert.equal(a.match.send('later').seq, GOMOKU_SEND_MAX_FRAMES + 1)
    await waitFor(() => b.match.getState().messages.at(-1)?.text === 'later')
    assert.equal(b.match.getState().status, 'matched')
    assert.equal(a.match.getState().status, 'matched')
    a.match.destroy()
    b.match.destroy()
  })

  it('goes back to the lobby on bye before any frame, as for a late accept (§4.2)', async () => {
    const a = createNode()
    a.match.start()
    const { conn: toProposer, deliver } = scriptedPeer(a)
    deliver({ type: 'propose', nonce: 'e'.repeat(32), mode: 'normal' })
    assert.equal(sentOn(toProposer).at(-1).type, 'accept')
    assert.equal(a.match.getState().status, 'matched')
    // The proposer had timed out and answers the late accept with bye.
    deliver({ type: 'bye' })
    const state = a.match.getState()
    assert.equal(state.status, 'searching')
    assert.equal(state.endReason, null)
    assert.equal(state.game, null)
    assert.equal(a.swarms.length, 2)
    await waitFor(() => a.swarms[0].destroyed)
    a.match.destroy()
  })

  it('still ends on bye once the game has started', async () => {
    const a = createNode()
    a.match.start()
    const { deliver } = scriptedPeer(a)
    deliver({ type: 'propose', nonce: 'f'.repeat(32), mode: 'normal' })
    deliver({ type: 'msg', seq: 1, text: 'hi' })
    deliver({ type: 'bye' })
    assert.equal(a.match.getState().status, 'ended')
    assert.equal(a.match.getState().endReason, 'left')
    a.match.destroy()
  })

  it('closes on malformed or oversized frames', () => {
    const a = createNode()
    a.match.start()
    const { conn: toOther } = scriptedPeer(a)
    toOther.channel.onmessage('not json')
    assert.equal(toOther.destroyed, true)
    a.match.destroy()
  })

  it('ends on bye, keeps the messages until next, then uses a new key (S3, S4)', async () => {
    const a = createNode()
    const b = createNode()
    a.match.start()
    b.match.start()
    connect(a.swarm, b.swarm)
    await waitFor(() => a.match.getState().status === 'matched')
    await waitFor(() => b.match.getState().status === 'matched')
    b.match.send('bye now')
    await waitFor(() => a.match.getState().messages.length === 1)
    const firstSwarm = a.swarm
    b.match.leave()
    await waitFor(() => a.match.getState().status === 'ended')
    assert.equal(a.match.getState().endReason, 'left')
    assert.equal(a.match.getState().messages.length, 1)
    await waitFor(() => firstSwarm.destroyed)
    assert.equal(b.match.getState().status, 'idle')
    assert.equal(b.match.getState().messages.length, 0)

    a.match.next()
    assert.equal(a.match.getState().status, 'searching')
    assert.equal(a.match.getState().messages.length, 0)
    assert.equal(a.swarms.length, 2)
    assert.notDeepEqual(a.swarms[0].publicKey, a.swarms[1].publicKey)
    a.match.destroy()
    b.match.destroy()
  })

  it('ends when the chat connection drops', async () => {
    const a = createNode()
    const b = createNode()
    a.match.start()
    b.match.start()
    const [left] = connect(a.swarm, b.swarm)
    await waitFor(() => a.match.getState().status === 'matched')
    left.destroy()
    await waitFor(() => b.match.getState().status === 'ended')
    assert.equal(b.match.getState().endReason, 'disconnected')
    a.match.destroy()
    b.match.destroy()
  })

  it('refuses to send without a match and rejects bad text', async () => {
    const a = createNode()
    assert.throws(() => a.match.send('hi'), { code: 'NOT_MATCHED' })
    const b = createNode()
    a.match.start()
    b.match.start()
    connect(a.swarm, b.swarm)
    await waitFor(() => a.match.getState().status === 'matched')
    assert.throws(() => a.match.send('   '), { code: 'VALIDATION_ERROR' })
    // Short enough in code points, too large once escaped (vectors).
    const oversized = VECTORS.text.find(item => item.sendable === false)
    assert.throws(() => a.match.send(vectorText(oversized)), {
      code: 'VALIDATION_ERROR',
    })
    const longest = VECTORS.text.find(item => item.frameBytes === 4044)
    assert.equal(a.match.send(vectorText(longest)).seq, 1)
    a.match.destroy()
    b.match.destroy()
    assert.throws(() => a.match.start(), { code: 'STOPPED' })
  })

  it('masks objectionable words it sends and receives (§6)', async () => {
    const a = createNode()
    const b = createNode()
    a.match.start()
    b.match.start()
    connect(a.swarm, b.swarm)
    await waitFor(() => b.match.getState().status === 'matched')
    b.match.send('you are a 傻逼')
    await waitFor(() => a.match.getState().messages.length === 1)
    assert.equal(a.match.getState().messages[0].text, 'you are a ＊＊')
    assert.equal(b.match.getState().messages[0].text, 'you are a ＊＊')

    // A peer that does not filter: the receiver still masks.
    const c = createNode()
    c.match.start()
    const { deliver } = scriptedPeer(c)
    deliver({ type: 'propose', nonce: 'e'.repeat(32), mode: 'normal' })
    deliver({ type: 'msg', seq: 1, text: 'fuck off' })
    assert.equal(c.match.getState().messages[0].text, '＊＊＊＊ off')
    for (const node of [a, b, c]) node.match.destroy()
  })

  it('blocks: ends the game, hides their messages, and allows next', async () => {
    const a = createNode()
    assert.throws(() => a.match.block(), { code: 'NOT_MATCHED' })
    const b = createNode()
    a.match.start()
    b.match.start()
    connect(a.swarm, b.swarm)
    await waitFor(() => a.match.getState().status === 'matched')
    await waitFor(() => b.match.getState().status === 'matched')
    b.match.send('rude message')
    await waitFor(() => a.match.getState().messages.length === 1)
    a.match.send('please stop')

    const state = a.match.block()
    assert.equal(state.status, 'ended')
    assert.equal(state.endReason, 'blocked')
    assert.deepEqual(
      state.messages.map(message => [message.from, message.text]),
      [['me', 'please stop']]
    )
    assert.ok(state.game, 'the board stays visible')
    await waitFor(() => b.match.getState().status === 'ended')
    assert.equal(b.match.getState().endReason, 'left')

    // Blocking again after the game ended only hides messages.
    assert.equal(a.match.block().endReason, 'blocked')

    a.match.next()
    assert.equal(a.match.getState().status, 'searching')
    assert.equal(a.match.getState().messages.length, 0)
    a.match.destroy()
    b.match.destroy()
  })
})

function stonesOf(cells) {
  const stones = {}
  cells.forEach((value, cell) => {
    if (value !== EMPTY) stones[cell] = value
  })
  return stones
}

describe('gomoku opening from the shared seed (§5)', () => {
  it('derives every setup vector', () => {
    for (const item of VECTORS.setup) {
      const seed = deriveGameSeed(
        item.mode,
        item.initiatorNonce,
        item.responderNonce
      )
      assert.equal(Buffer.from(seed).toString('hex'), item.seed)
      const draw = createSeedDraw(seed)
      assert.deepEqual([draw(2), draw(81), draw(80), draw(5)], item.firstDraws)
      const setup = deriveGameSetup(item.mode, seed)
      assert.deepEqual(
        stonesOf(setup.cells),
        Object.fromEntries(
          Object.entries(item.stones).map(([cell, value]) => [cell, value])
        )
      )
      assert.equal(
        setup.initiatorColor === BLACK ? 'black' : 'white',
        item.initiatorColor
      )
    }
  })

  it('binds the seed to the mode', () => {
    const nonce = '1'.repeat(32)
    const salt = '2'.repeat(32)
    assert.notDeepEqual(
      deriveGameSeed('normal', nonce, salt),
      deriveGameSeed('blocked', nonce, salt)
    )
  })
})

async function matchedPair(mode = 'normal') {
  const a = createNode()
  const b = createNode()
  a.match.start(mode)
  b.match.start(mode)
  connect(a.swarm, b.swarm)
  await waitFor(
    () =>
      a.match.getState().status === 'matched' &&
      b.match.getState().status === 'matched'
  )
  const black = a.match.getState().game.myColor === 'black' ? a : b
  const white = black === a ? b : a
  return { a, b, black, white }
}

describe('GomokuMatch game', () => {
  it('gives both sides the same opening and opposite colors in every mode (S6)', async () => {
    for (const mode of ['normal', 'opening', 'blocked']) {
      const { a, b } = await matchedPair(mode)
      const one = a.match.getState()
      const two = b.match.getState()
      assert.equal(one.mode, mode)
      assert.deepEqual(one.game.cells, two.game.cells)
      assert.notEqual(one.game.myColor, two.game.myColor)
      assert.equal(one.game.turn, 'black')
      const blocked = one.game.cells.filter(cell => cell === BLOCKED).length
      if (mode === 'blocked') assert.ok(blocked >= 6 && blocked <= 10)
      else assert.equal(blocked, 0)
      const stones = one.game.cells.filter(c => c === 1 || c === 2).length
      if (mode === 'opening') assert.ok(stones === 4 || stones === 6)
      else assert.equal(stones, 0)
      a.match.destroy()
      b.match.destroy()
    }
  })

  it('matches different modes and plays the proposer’s (S6)', async () => {
    // b never gets to propose, so a is the initiator.
    const a = createNode()
    const b = createNode({ jitterMs: 1_000_000, random: () => 0.9 })
    a.match.start('blocked')
    b.match.start('normal')
    assert.deepEqual(a.swarm.joined, b.swarm.joined)
    connect(a.swarm, b.swarm)
    await waitFor(
      () =>
        a.match.getState().status === 'matched' &&
        b.match.getState().status === 'matched'
    )
    const one = a.match.getState()
    const two = b.match.getState()
    assert.equal(one.mode, 'blocked')
    assert.equal(two.mode, 'blocked')
    assert.deepEqual(one.game.cells, two.game.cells)
    assert.ok(one.game.cells.includes(BLOCKED))
    assert.notEqual(one.game.myColor, two.game.myColor)
    // The next search goes back to the mode b picked.
    b.match.next()
    assert.equal(b.match.getState().mode, 'normal')
    a.match.destroy()
    b.match.destroy()
  })

  it('plays the smaller key’s mode when different modes cross (S5, S6)', async () => {
    for (const mineSmaller of [true, false]) {
      const a = createNode({ proposeTimeoutMs: 10_000 })
      a.match.start('blocked')
      const { conn, deliver } = scriptedPeer(a)
      conn.publicKey = Buffer.alloc(32, mineSmaller ? 1 : 2)
      conn.remotePublicKey = Buffer.alloc(32, mineSmaller ? 2 : 1)
      await waitFor(() => sentOn(conn).some(f => f.type === 'propose'))
      const mine = sentOn(conn)[0].nonce
      const theirs = 'a'.repeat(32)
      deliver({ type: 'propose', nonce: theirs, mode: 'opening' })
      const mode = mineSmaller ? 'blocked' : 'opening'
      const nonces = mineSmaller ? [mine, theirs] : [theirs, mine]
      const state = a.match.getState()
      assert.equal(state.status, 'matched')
      assert.equal(state.mode, mode)
      assert.deepEqual(state.game.cells, [
        ...deriveGameSetup(mode, deriveGameSeed(mode, ...nonces)).cells,
      ])
      a.match.destroy()
    }
  })

  it('plays the proposed mode when the user switches before the answer', async () => {
    const a = createNode({ proposeTimeoutMs: 10_000 })
    a.match.start('blocked')
    const { conn, deliver } = scriptedPeer(a)
    await waitFor(() => sentOn(conn).some(f => f.type === 'propose'))
    const { nonce } = sentOn(conn)[0]
    a.match.start('normal')
    const salt = 'b'.repeat(32)
    deliver({ type: 'accept', nonce, salt })
    const state = a.match.getState()
    assert.equal(state.mode, 'blocked')
    assert.deepEqual(state.game.cells, [
      ...deriveGameSetup('blocked', deriveGameSeed('blocked', nonce, salt))
        .cells,
    ])
    a.match.destroy()
  })

  it('declines a proposal for a mode it does not know', () => {
    const a = createNode()
    a.match.start()
    const { conn, deliver } = scriptedPeer(a)
    deliver({ type: 'propose', nonce: 'c'.repeat(32), mode: 'fast' })
    assert.equal(sentOn(conn).at(-1).type, 'decline')
    assert.equal(a.match.getState().status, 'searching')
    a.match.destroy()
  })

  it('relays moves, keeps boards equal and ends on five in a row (S7)', async () => {
    const { a, b, black, white } = await matchedPair()
    assert.throws(() => white.match.move(0), { code: 'NOT_YOUR_TURN' })
    assert.throws(() => black.match.move(225), { code: 'ILLEGAL_MOVE' })
    // Black builds row 7 from column 3; white answers on row 9.
    const plays = [
      [black, 108],
      [white, 138],
      [black, 109],
      [white, 139],
      [black, 110],
      [white, 140],
      [black, 111],
      [white, 141],
      [black, 112],
    ]
    for (const [side, cell] of plays) {
      const before = side.match.getState().game.moves
      side.match.move(cell)
      const other = side === black ? white : black
      await waitFor(() => other.match.getState().game.moves === before + 1)
      assert.deepEqual(
        other.match.getState().game.cells,
        side.match.getState().game.cells
      )
    }
    assert.equal(black.match.getState().game.result, 'win')
    assert.equal(white.match.getState().game.result, 'lose')
    assert.deepEqual(
      white.match.getState().game.winLine,
      [108, 109, 110, 111, 112]
    )
    assert.throws(() => white.match.move(0), { code: 'GAME_OVER' })
    assert.throws(() => black.match.move(0), { code: 'GAME_OVER' })
    a.match.destroy()
    b.match.destroy()
  })

  it('ends the game when the opponent sends an illegal move', async () => {
    const a = createNode()
    a.match.start()
    const { conn, deliver } = scriptedPeer(a)
    deliver({ type: 'propose', nonce: 'd'.repeat(32), mode: 'normal' })
    const state = a.match.getState()
    assert.equal(state.status, 'matched')
    if (state.game.myColor === 'black') {
      deliver({ type: 'move', seq: 1, cell: 112 })
    } else {
      deliver({ type: 'move', seq: 1, cell: 225 })
    }
    assert.equal(a.match.getState().status, 'ended')
    assert.equal(a.match.getState().endReason, 'invalid')
    assert.deepEqual(sentOn(conn).at(-1), { type: 'bye', version: 1 })
    a.match.destroy()
  })

  it('uses the crossed-proposal rule to agree on one seed (S5)', async () => {
    for (let run = 0; run < 5; run++) {
      const { a, b } = await matchedPair('blocked')
      assert.deepEqual(
        a.match.getState().game.cells,
        b.match.getState().game.cells
      )
      assert.notEqual(
        a.match.getState().game.myColor,
        b.match.getState().game.myColor
      )
      a.match.destroy()
      b.match.destroy()
    }
  })

  it('rejects an accept without a valid salt', async () => {
    const a = createNode({ proposeTimeoutMs: 10_000 })
    a.match.start()
    const { conn, deliver } = scriptedPeer(a)
    await waitFor(() => sentOn(conn).some(f => f.type === 'propose'))
    const { nonce, mode } = sentOn(conn).find(f => f.type === 'propose')
    assert.equal(mode, 'normal')
    deliver({ type: 'accept', nonce })
    assert.equal(a.match.getState().status, 'searching')
    assert.equal(conn.destroyed, true)
    a.match.destroy()
  })

  it('switches modes while searching but not during a game', async () => {
    const a = createNode()
    a.match.start('normal')
    a.match.start('opening')
    assert.equal(a.match.getState().mode, 'opening')
    // The lobby is shared: switching does not start the search over.
    assert.equal(a.swarms.length, 1)
    assert.equal(a.swarm.destroyed, false)
    assert.throws(() => a.match.start('fast'), { code: 'VALIDATION_ERROR' })
    a.match.destroy()

    const { a: one, b: two, black, white } = await matchedPair()
    assert.throws(() => one.match.start('blocked'), {
      code: 'GAME_IN_PROGRESS',
    })
    // Next always works and may change the mode.
    two.match.next('blocked')
    assert.equal(two.match.getState().mode, 'blocked')
    assert.equal(two.match.getState().status, 'searching')
    assert.ok(black && white)
    one.match.destroy()
    two.match.destroy()
  })

  it('reports no game before a match and forgets it on leave', async () => {
    const { a, b } = await matchedPair()
    // Say something first: a bye before any frame sends `a` back to the
    // lobby instead of ending (§4.5).
    b.match.send('bye')
    await waitFor(() => a.match.getState().messages.length === 1)
    b.match.leave()
    assert.equal(b.match.getState().game, null)
    await waitFor(() => a.match.getState().status === 'ended')
    assert.notEqual(a.match.getState().game, null)
    assert.throws(() => a.match.move(112), { code: 'NOT_MATCHED' })
    a.match.next()
    assert.equal(a.match.getState().game, null)
    a.match.destroy()
    b.match.destroy()
  })
})
