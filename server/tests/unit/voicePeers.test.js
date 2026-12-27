import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { VoicePeers, voiceIceServers } from '../../src/core/voicePeers.js'

const flush = () => new Promise(resolve => setImmediate(resolve))

// Follows the signaling states a browser goes through; connectivity is set by
// the test.
class FakePeer extends EventTarget {
  static count = 0
  id = ++FakePeer.count
  signalingState = 'stable'
  connectionState = 'new'
  localDescription = null
  remoteDescription = null
  tracks = []
  candidates = []
  offers = []
  addTrack(track) {
    this.tracks.push(track)
  }
  async createOffer(options) {
    this.offers.push(Boolean(options?.iceRestart))
    return this.describe('offer')
  }
  async createAnswer() {
    assert.equal(this.signalingState, 'have-remote-offer')
    return this.describe('answer')
  }
  describe(type) {
    return { type, sdp: `v=0\r\na=fingerprint:sha-256 ${this.id}\r\n` }
  }
  async setLocalDescription(value) {
    this.localDescription = value
    this.signalingState = value.type === 'offer' ? 'have-local-offer' : 'stable'
  }
  async setRemoteDescription(value) {
    await flush()
    if (!value.sdp.startsWith('v=0')) throw new Error('bad sdp')
    this.remoteDescription = value
    this.signalingState =
      value.type === 'offer' ? 'have-remote-offer' : 'stable'
  }
  async addIceCandidate(candidate) {
    assert.ok(this.remoteDescription, 'candidate before the description')
    this.candidates.push(candidate)
  }
  close() {
    this.connectionState = 'closed'
  }
  become(state) {
    this.connectionState = state
    this.dispatchEvent(new Event('connectionstatechange'))
  }
  gather(candidate) {
    const event = new Event('icecandidate')
    event.candidate = { toJSON: () => ({ candidate }) }
    this.dispatchEvent(event)
  }
}

function side(localSessionId) {
  const view = { sent: [], states: [], created: [], now: 1000 }
  view.peers = new VoicePeers({
    localSessionId,
    stream: { getTracks: () => ['mic'] },
    createPeer: () => {
      const peer = new FakePeer()
      view.created.push(peer)
      return peer
    },
    sendSignal: (sessionId, signal) => view.sent.push({ sessionId, signal }),
    onState: (_id, state) => view.states.push(state),
    now: () => view.now,
  })
  view.take = () => view.sent.splice(0).map(item => item.signal)
  return view
}

async function connected() {
  const a = side('voice-a')
  const b = side('voice-b')
  a.peers.connect('voice-b')
  b.peers.connect('voice-a')
  await flush()
  for (const signal of a.take()) await b.peers.handleSignal('voice-a', signal)
  for (const signal of b.take()) await a.peers.handleSignal('voice-b', signal)
  a.created[0].become('connected')
  b.created[0].become('connected')
  return { a, b }
}

describe('voice connections', () => {
  it('lets only the smaller session ID offer, with the local audio attached', async () => {
    const { a, b } = await connected()
    assert.equal(a.created.length, 1)
    assert.equal(b.created.length, 1)
    assert.deepEqual(a.created[0].tracks, ['mic'])
    assert.deepEqual(b.created[0].tracks, ['mic'])
    assert.deepEqual(a.states, ['connecting', 'connected'])
    assert.deepEqual(b.created[0].offers, [])
    // An offer from the side that must not offer is ignored.
    await a.peers.handleSignal('voice-b', { type: 'offer', sdp: 'v=0' })
    assert.deepEqual(a.take(), [])
  })

  it('holds candidates until the description is set', async () => {
    const a = side('voice-a')
    const b = side('voice-b')
    a.peers.connect('voice-b')
    await flush()
    const [offer] = a.take()
    await b.peers.handleSignal('voice-a', {
      type: 'candidate',
      candidate: { candidate: 'early' },
    })
    const pending = b.peers.handleSignal('voice-a', offer)
    const late = b.peers.handleSignal('voice-a', {
      type: 'candidate',
      candidate: { candidate: 'late' },
    })
    await Promise.all([pending, late])
    assert.deepEqual(
      b.created[0].candidates.map(item => item.candidate),
      ['early', 'late']
    )
    a.created[0].gather('mine')
    assert.deepEqual(a.take(), [
      { type: 'candidate', candidate: { candidate: 'mine' } },
    ])
  })

  it('ignores a candidate on the offering side before it has connected', async () => {
    const a = side('voice-a')
    await a.peers.handleSignal('voice-b', {
      type: 'candidate',
      candidate: { candidate: 'x' },
    })
    assert.equal(a.created.length, 0)
    a.peers.connect('voice-b')
    await flush()
    assert.equal(a.take()[0].type, 'offer')
  })

  it('restarts ICE after three seconds of dropout, but not for a short one', async () => {
    const { a, b } = await connected()
    a.created[0].become('disconnected')
    b.created[0].become('disconnected')
    a.now += 2000
    a.peers.tick()
    a.created[0].become('connected')
    a.now += 60000
    a.peers.tick()
    await flush()
    assert.deepEqual(a.take(), [])

    a.created[0].become('disconnected')
    a.now += 3000
    b.now += 60000
    a.peers.tick()
    b.peers.tick()
    await flush()
    assert.deepEqual(b.take(), [])
    const [offer] = a.take()
    assert.deepEqual(a.created[0].offers, [false, true])
    await b.peers.handleSignal('voice-a', offer)
    await a.peers.handleSignal('voice-b', b.take()[0])
    a.created[0].become('connected')
    assert.equal(b.created.length, 1)
    assert.deepEqual(a.states.slice(-2), ['reconnecting', 'connected'])
  })

  it('sends the offer again when no answer arrives', async () => {
    const a = side('voice-a')
    a.peers.connect('voice-b')
    await flush()
    assert.equal(a.take().length, 1)
    a.now += 9999
    a.peers.tick()
    await flush()
    assert.equal(a.take().length, 0)
    a.now += 1
    a.peers.tick()
    await flush()
    assert.equal(a.take().length, 1)
  })

  it('reports a call that never connected as failed until it does', async () => {
    const a = side('voice-a')
    a.peers.connect('voice-b')
    await flush()
    a.created[0].become('failed')
    a.peers.tick()
    await flush()
    a.created[0].become('disconnected')
    assert.deepEqual(a.states, ['connecting', 'failed'])
    a.created[0].become('connected')
    assert.equal(a.states.at(-1), 'connected')
  })

  it('stops saying connecting after 30 seconds without a result', async () => {
    const b = side('voice-b')
    await b.peers.handleSignal('voice-a', { type: 'offer', sdp: 'v=0' })
    b.now += 29999
    b.peers.tick()
    assert.deepEqual(b.states, ['connecting'])
    b.now += 1
    b.peers.tick()
    assert.deepEqual(b.states, ['connecting', 'failed'])
    b.created[0].become('connected')
    assert.equal(b.states.at(-1), 'connected')
  })

  it('starts over when the other side comes back with a new certificate', async () => {
    const { a, b } = await connected()
    a.peers.closeAll()
    a.peers.connect('voice-b')
    await flush()
    await b.peers.handleSignal('voice-a', a.take()[0])
    assert.equal(b.created.length, 2)
    assert.equal(b.created[0].connectionState, 'closed')
    assert.equal(b.take()[0].type, 'answer')

    // The answering side was replaced: the offering side makes a new offer.
    await a.peers.handleSignal('voice-b', {
      type: 'answer',
      sdp: b.created[1].localDescription.sdp,
    })
    await a.peers.handleSignal('voice-b', {
      type: 'answer',
      sdp: 'v=0\r\na=fingerprint:sha-256 other\r\n',
    })
    await flush()
    assert.equal(a.created.length, 3)
    assert.equal(a.take().at(-1).type, 'offer')
  })

  it('survives a broken description and stops after close', async () => {
    const b = side('voice-b')
    await b.peers.handleSignal('voice-a', { type: 'offer', sdp: 'junk' })
    assert.deepEqual(b.take(), [])
    const { a } = await connected()
    a.peers.closeAll()
    a.created[0].become('failed')
    a.now += 60000
    a.peers.tick()
    await flush()
    assert.deepEqual(a.take(), [])
    assert.equal(a.states.at(-1), 'connected')
  })
})

it('reads STUN servers from a comma-separated list', () => {
  assert.deepEqual(voiceIceServers('stun:a:1, turn:b ,stuns:c'), [
    { urls: ['stun:a:1', 'stuns:c'] },
  ])
  assert.deepEqual(voiceIceServers('turn:b'), [])
  assert.match(voiceIceServers('')[0].urls[0], /^stun:/)
})
