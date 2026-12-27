import assert from 'node:assert/strict'
import test from 'node:test'
import b4a from 'b4a'
import {
  defaultWallet,
  deviceFor,
} from '../../backend/signed-message.test-helper.mjs'
import { verifySignedEnvelope } from '../../backend/chat-signatures-v2.mjs'
import {
  buildVoiceEventFrame,
  createVoiceRoomState,
  parseVoiceWebSocketMessage,
  reduceVoiceEvent,
  parseVoiceEvent,
  pruneVoiceRoom,
  VoiceNodeSession,
  VoiceWebSocketSession,
  type VoiceSocket,
} from './voiceProtocol'

const channel = 'ab'.repeat(32)
async function voiceIdentity() {
  const device = await deviceFor(defaultWallet)
  return {
    version: 2,
    username: 'Alice',
    syncKey: '',
    address: defaultWallet.address,
    device: { ...device, secretKey: b4a.toString(device.secretKey, 'hex') },
  }
}

test('signs a voice join for the public channel ID', async () => {
  const frame = buildVoiceEventFrame(channel, 'join', {
    identity: await voiceIdentity(),
    sessionId: 'voice-local',
    profile: { displayName: 'Alice' },
    micMuted: false,
  })
  const signed = JSON.parse(frame).data.signed
  assert.equal(verifySignedEnvelope(signed, { channelId: channel }).ok, true)
  const parsed = signed.body
  assert.equal(parsed.channelId, channel)
  assert.equal(parsed.event, 'join')
  assert.equal(parsed.sessionId, 'voice-local')
  assert.equal(parsed.micMuted, false)
  assert.equal(typeof parsed.createdAt, 'number')
})

test('normalizes server sender and applies room state updates', () => {
  const state = createVoiceRoomState('room')
  const event = parseVoiceWebSocketMessage(
    JSON.stringify({
      event: 'channel:voice',
      data: {
        channelKey: 'room',
        event: 'join',
        sessionId: 'voice-remote',
        sender: { address: 'a1', displayName: 'Bob' },
        timestamp: 10,
      },
    })
  )
  assert.ok(event)
  const joined = reduceVoiceEvent(state, event, 'voice-local')
  assert.equal(joined.participants['voice-remote']?.displayName, 'Bob')
  const muted = reduceVoiceEvent(
    joined,
    { ...event, event: 'state', micMuted: true, timestamp: 20 },
    'voice-local'
  )
  assert.equal(muted.participants['voice-remote']?.micMuted, true)
  const left = reduceVoiceEvent(
    muted,
    { ...event, event: 'leave', timestamp: 30 },
    'voice-local'
  )
  assert.equal(left.participants['voice-remote'], undefined)
})

test('voice session subscribes, joins, updates state and leaves', async () => {
  class FakeSocket implements VoiceSocket {
    readyState = 0
    onopen: (() => void) | null = null
    onmessage: ((event: { data: unknown }) => void) | null = null
    onerror: (() => void) | null = null
    onclose: (() => void) | null = null
    sent: string[] = []
    send(data: string) {
      this.sent.push(data)
    }
    close() {
      this.readyState = 3
      this.onclose?.()
    }
    open() {
      this.readyState = 1
      this.onopen?.()
    }
  }

  const socket = new FakeSocket()
  const session = new VoiceWebSocketSession({
    baseUrl: 'https://node.example',
    invite: 'invite',
    identity: await voiceIdentity(),
    channel: 'room',
    sessionId: 'voice-local',
    webSocketFactory: () => socket,
  })
  const joining = session.join()
  await new Promise(resolve => setTimeout(resolve, 0))
  socket.open()
  await joining
  assert.equal(socket.sent.length, 1)
  socket.onmessage?.({
    data: JSON.stringify({
      event: 'channel:subscribed',
      data: { channel: 'room', channelKey: channel },
    }),
  })
  session.setMuted(true)
  session.heartbeat()
  session.sendSignal('voice-remote', { type: 'offer', sdp: 'v=0' })
  session.leave()
  const frames = socket.sent.map(value => JSON.parse(value))
  assert.equal(frames[0].event, 'channel:subscribe')
  assert.deepEqual(
    frames.slice(1).map(frame => frame.event),
    [
      'channel:voice:join',
      'channel:voice:state',
      'channel:voice:heartbeat',
      'channel:voice:signal',
      'channel:voice:leave',
    ]
  )
  session.close()
})

test('the built-in node session answers its own channel and cleans up', async () => {
  const sent: Array<Record<string, unknown>> = []
  let listener: ((event: unknown) => void) | undefined
  let subscriptions = 0
  const received: string[] = []
  const session = new VoiceNodeSession({
    identity: await voiceIdentity(),
    channel: 'room',
    sessionId: 'voice-local',
    resolveChannelId: async () => channel,
    sendVoice: async input => {
      assert.equal(input.channelName, channel)
      sent.push(input.signed.body)
    },
    subscribeVoice: next => {
      subscriptions += 1
      listener = next
      return () => {
        subscriptions -= 1
      }
    },
    onEvent: event => received.push(`${event.channel}:${event.event}`),
  })
  await session.connect()
  assert.equal(sent.length, 0)
  await session.join()
  await session.connect()
  assert.equal(subscriptions, 1)
  const event = {
    event: 'join',
    channelId: channel,
    sessionId: 'voice-remote',
    sender: { address: `0x${'b'.repeat(40)}` },
  }
  listener?.(event)
  listener?.({ ...event, channelId: 'cd'.repeat(32) })
  listener?.({ ...event, event: 'signal', transport: 'other' })
  assert.deepEqual(received, ['room:join'])
  assert.equal(
    parseVoiceEvent({
      ...event,
      event: 'signal',
      transport: 'webrtc1',
      signal: { type: 'answer', sdp: 'v=0\r\ns=-\r\n' },
    })?.signal?.sdp,
    'v=0\r\ns=-\r\n'
  )
  const now = Date.now()
  session.tick(now + 14_000)
  session.tick(now + 15_100)
  session.tick(now + 16_000)
  session.close()
  assert.deepEqual(
    sent.map(body => body.event),
    ['join', 'heartbeat', 'leave']
  )
  assert.equal(subscriptions, 0)
  await assert.rejects(session.connect())
})

test('drops participants that went silent, by the local clock', async () => {
  const state = reduceVoiceEvent(
    createVoiceRoomState('room', 'voice-local', '0xa'),
    {
      channel: 'room',
      event: 'join',
      sessionId: 'voice-remote',
      sender: { address: '0xb' },
      // This peer's clock is a minute behind.
      timestamp: Date.now() - 60_000,
    },
    'voice-local'
  )
  assert.equal(pruneVoiceRoom(state), state)
  assert.deepEqual(
    Object.keys(pruneVoiceRoom(state, Date.now() + 46_000).participants),
    ['voice-local']
  )
})
