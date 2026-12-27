import type {
  ChannelVoiceListener,
  MobileIdentity,
  SendChannelMessageInput,
} from '../mobileCore/types'
import { createClientMessageId } from './chatProtocol'
import { isChannelId, signChatBody, type SignedEnvelope } from './chatSigning'

export type VoiceEventName = 'join' | 'state' | 'heartbeat' | 'leave' | 'signal'

export type VoiceSignalType = 'offer' | 'answer' | 'candidate'

export type VoiceSignal = {
  type: VoiceSignalType
  sdp?: string
  candidate?: Record<string, unknown>
}

export type VoiceProfile = {
  displayName?: string
  avatar?: string
  profileUpdatedAt?: number
}

export type VoiceParticipant = VoiceProfile & {
  sessionId: string
  address: string
  micMuted: boolean
  joinedAt: number
  lastSeen: number
  local: boolean
}

export type VoiceEvent = {
  channel: string
  event: VoiceEventName
  sessionId: string
  targetSessionId?: string
  sender?: VoiceProfile & { address: string }
  micMuted?: boolean
  signal?: VoiceSignal
  timestamp: number
}

export type VoiceRoomState = {
  channel: string
  participants: Record<string, VoiceParticipant>
}

const EVENT_NAMES = new Set<VoiceEventName>([
  'join',
  'state',
  'heartbeat',
  'leave',
  'signal',
])
const SIGNAL_TYPES = new Set<VoiceSignalType>(['offer', 'answer', 'candidate'])

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function string(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

export function createVoiceSessionId(random = Math.random) {
  return `voice-${Date.now()}-${Math.floor(random() * 0xffffffff).toString(36)}`
}

type VoiceEventInput = {
  identity: MobileIdentity
  sessionId: string
  profile?: VoiceProfile
  micMuted?: boolean
  targetSessionId?: string
  signal?: VoiceSignal
}

function signVoiceEvent(
  channel: string,
  event: VoiceEventName,
  input: VoiceEventInput
): SignedEnvelope {
  const normalizedChannel = string(channel)
  const sessionId = string(input.sessionId)
  if (!normalizedChannel) throw new Error('channel is required')
  if (!sessionId) throw new Error('sessionId is required')
  if (!EVENT_NAMES.has(event)) throw new Error('invalid voice event')
  const body = {
    kind: 'voice',
    channelId: normalizedChannel,
    author: input.identity.address.toLowerCase(),
    createdAt: Date.now(),
    id: createClientMessageId(),
    ...(event === 'signal' ? { transport: 'webrtc1' } : {}),
    event,
    sessionId,
    ...(input.profile?.displayName
      ? { displayName: input.profile.displayName }
      : {}),
    ...(input.profile?.avatar ? { avatar: input.profile.avatar } : {}),
    ...(input.profile?.profileUpdatedAt === undefined
      ? {}
      : { profileUpdatedAt: input.profile.profileUpdatedAt }),
    ...(input.micMuted === undefined ? {} : { micMuted: input.micMuted }),
    ...(input.targetSessionId
      ? { targetSessionId: input.targetSessionId }
      : {}),
    ...(input.signal ? { signal: input.signal } : {}),
  }
  return signChatBody(body, input.identity)
}

export function buildVoiceEventFrame(
  channel: string,
  event: VoiceEventName,
  input: VoiceEventInput
) {
  const signed = signVoiceEvent(channel, event, input)
  return JSON.stringify({
    event: `channel:voice:${event}`,
    data: { channel: signed.body.channelId, signed },
  })
}

export function parseVoiceWebSocketMessage(raw: string): VoiceEvent | null {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  const outer = record(value)
  const outerEvent = string(outer.event)
  if (
    outerEvent !== 'channel:voice' &&
    !outerEvent.startsWith('channel:voice:')
  )
    return null
  return parseVoiceEvent({
    event: outerEvent.slice('channel:voice:'.length),
    ...record(outer.data),
  })
}

/** Reads an event as a node reports it, over /ws or the app bridge. */
export function parseVoiceEvent(value: unknown): VoiceEvent | null {
  const data = record(value)
  const channel = string(data.channelKey || data.channel || data.channelId)
  const event = string(data.event) as VoiceEventName
  const sessionId = string(data.sessionId)
  if (event === 'signal' && data.transport !== 'webrtc1') return null
  if (!channel || !sessionId || !EVENT_NAMES.has(event)) return null
  const senderRecord = record(data.sender)
  const senderAddress = string(senderRecord.address || data.address)
  const signalRecord = record(data.signal)
  const signalType = string(signalRecord.type) as VoiceSignalType
  const signal = SIGNAL_TYPES.has(signalType)
    ? {
        type: signalType,
        // SDP is passed on unchanged: without its last line break it is invalid.
        ...(typeof signalRecord.sdp === 'string' && signalRecord.sdp
          ? { sdp: signalRecord.sdp }
          : {}),
        ...(signalRecord.candidate && typeof signalRecord.candidate === 'object'
          ? { candidate: record(signalRecord.candidate) }
          : {}),
      }
    : undefined
  const timestamp = Number(data.timestamp)
  return {
    channel,
    event,
    sessionId,
    ...(string(data.targetSessionId)
      ? { targetSessionId: string(data.targetSessionId) }
      : {}),
    ...(senderAddress
      ? {
          sender: {
            address: senderAddress,
            ...(string(senderRecord.displayName || data.displayName)
              ? {
                  displayName: string(
                    senderRecord.displayName || data.displayName
                  ),
                }
              : {}),
            ...(string(senderRecord.avatar || data.avatar)
              ? { avatar: string(senderRecord.avatar || data.avatar) }
              : {}),
            ...(Number.isFinite(Number(senderRecord.profileUpdatedAt))
              ? { profileUpdatedAt: Number(senderRecord.profileUpdatedAt) }
              : {}),
          },
        }
      : {}),
    ...(typeof data.micMuted === 'boolean' ? { micMuted: data.micMuted } : {}),
    ...(signal ? { signal } : {}),
    timestamp:
      Number.isFinite(timestamp) && timestamp > 0 ? timestamp : Date.now(),
  }
}

export function reduceVoiceEvent(
  state: VoiceRoomState,
  event: VoiceEvent,
  localSessionId = ''
): VoiceRoomState {
  if (event.channel !== state.channel || event.sessionId === localSessionId)
    return state
  const current = state.participants[event.sessionId]
  if (event.event === 'leave') {
    if (!current) return state
    const participants = { ...state.participants }
    delete participants[event.sessionId]
    return { ...state, participants }
  }
  const sender = event.sender
  if (!sender?.address && !current) return state
  const participant: VoiceParticipant = {
    sessionId: event.sessionId,
    address: sender?.address || current?.address || '',
    displayName:
      sender?.displayName ||
      current?.displayName ||
      sender?.address ||
      event.sessionId,
    ...(sender?.avatar || current?.avatar
      ? { avatar: sender?.avatar || current?.avatar }
      : {}),
    ...(sender?.profileUpdatedAt || current?.profileUpdatedAt
      ? {
          profileUpdatedAt:
            sender?.profileUpdatedAt || current?.profileUpdatedAt,
        }
      : {}),
    micMuted:
      typeof event.micMuted === 'boolean'
        ? event.micMuted
        : current?.micMuted || false,
    joinedAt: current?.joinedAt || event.timestamp,
    // Our own clock: a peer whose clock is behind must not look stale.
    lastSeen: Date.now(),
    local: false,
  }
  return {
    ...state,
    participants: { ...state.participants, [event.sessionId]: participant },
  }
}

export function createVoiceRoomState(
  channel: string,
  localSessionId?: string,
  localAddress?: string,
  profile: VoiceProfile = {}
): VoiceRoomState {
  const normalized = string(channel)
  if (!normalized) throw new Error('channel is required')
  if (!localSessionId || !localAddress)
    return { channel: normalized, participants: {} }
  const now = Date.now()
  return {
    channel: normalized,
    participants: {
      [localSessionId]: {
        ...profile,
        sessionId: localSessionId,
        address: localAddress,
        micMuted: false,
        joinedAt: now,
        lastSeen: now,
        local: true,
      },
    },
  }
}

/** Participants not heard from for this long are gone (voice.md §5). */
export const VOICE_STALE_MS = 45_000
const VOICE_HEARTBEAT_MS = 15_000
const VOICE_RECONNECT_MS = 3_000

export function pruneVoiceRoom(
  state: VoiceRoomState,
  now = Date.now()
): VoiceRoomState {
  const entries = Object.entries(state.participants)
  const live = entries.filter(
    ([, item]) => item.local || now - item.lastSeen <= VOICE_STALE_MS
  )
  return live.length === entries.length
    ? state
    : { ...state, participants: Object.fromEntries(live) }
}

type VoiceSessionOptions = {
  identity: MobileIdentity | null
  channel: string
  sessionId?: string
  profile?: VoiceProfile
  onEvent?: (event: VoiceEvent) => void
}

/** One participant's signaling. The audio itself is in useVoiceCall. */
export abstract class VoiceSession<
  Options extends VoiceSessionOptions = VoiceSessionOptions,
> {
  protected options: Options
  protected channelId = ''
  #joined = false
  #muted = false
  #heartbeatAt = 0
  #reconnectAt = 0
  readonly sessionId: string

  constructor(options: Options) {
    this.options = options
    if (isChannelId(options.channel)) this.channelId = options.channel
    this.sessionId = options.sessionId || createVoiceSessionId()
  }

  abstract get connected(): boolean
  abstract connect(): Promise<void>
  protected abstract transmit(
    event: VoiceEventName,
    input: VoiceEventInput
  ): void
  protected abstract disconnect(): void

  async join() {
    if (!this.options.identity) throw new Error('Sign in to join a voice room')
    await this.connect()
    this.#joined = true
    this.#heartbeatAt = Date.now()
    this.send('join')
  }

  /** Called about once a second: heartbeats, and signaling that dropped. */
  tick(now = Date.now()) {
    if (!this.#joined) return
    if (!this.connected) {
      if (now - this.#reconnectAt < VOICE_RECONNECT_MS) return
      this.#reconnectAt = now
      void this.connect().catch(() => {})
    } else if (now - this.#heartbeatAt >= VOICE_HEARTBEAT_MS) {
      this.#heartbeatAt = now
      this.heartbeat()
    }
  }

  setMuted(muted: boolean) {
    this.#muted = muted
    this.announce()
  }

  /** Tells participants who just joined that this one is here. */
  announce() {
    if (this.#joined) this.send('state')
  }

  heartbeat() {
    if (this.#joined) this.send('heartbeat')
  }

  sendSignal(targetSessionId: string, signal: VoiceSignal) {
    if (!targetSessionId || !signal) return
    this.send('signal', { targetSessionId, signal })
  }

  leave() {
    if (this.#joined) this.send('leave')
    this.#joined = false
    this.#muted = false
  }

  close() {
    this.leave()
    this.disconnect()
  }

  /** The node knows this connection and channel now. */
  protected ready() {
    if (this.#joined) this.send('join')
  }

  protected receive(event: VoiceEvent | null) {
    if (event && event.channel === this.channelId)
      this.options.onEvent?.({ ...event, channel: this.options.channel })
  }

  protected send(
    event: VoiceEventName,
    extra: { targetSessionId?: string; signal?: VoiceSignal } = {}
  ) {
    const { identity, profile } = this.options
    if (!this.connected || !identity || !this.channelId) return
    this.transmit(event, {
      identity,
      sessionId: this.sessionId,
      profile,
      micMuted: this.#muted,
      ...extra,
    })
  }
}

export type VoiceWebSocketSessionOptions = VoiceSessionOptions & {
  baseUrl: string
  invite: string
  webSocketFactory?: (url: string) => VoiceSocket
}

export type VoiceSocket = {
  readyState: number
  onopen: (() => void) | null
  onmessage: ((event: { data: unknown }) => void) | null
  onerror: (() => void) | null
  onclose: (() => void) | null
  send(data: string): void
  close(): void
}

const OPEN = 1

/** Signaling through a remote node's /ws. */
export class VoiceWebSocketSession extends VoiceSession<VoiceWebSocketSessionOptions> {
  #socket: VoiceSocket | null = null
  #connecting: Promise<void> | null = null
  #closed = false

  get connected() {
    return this.#socket?.readyState === OPEN
  }

  async connect() {
    if (this.connected) return
    this.#connecting ||= this.#open().finally(() => {
      this.#connecting = null
    })
    await this.#connecting
  }

  async #open() {
    const { buildAuthenticatedWebSocketUrl } =
      await import('../remoteNode/protocol')
    const url = await buildAuthenticatedWebSocketUrl(this.options)
    if (this.#closed) throw new Error('Voice session is closed')
    const factory =
      this.options.webSocketFactory ||
      (value => new WebSocket(value) as unknown as VoiceSocket)
    await new Promise<void>((resolve, reject) => {
      const socket = factory(url)
      let settled = false
      this.#socket = socket
      socket.onopen = () => {
        settled = true
        socket.send(
          JSON.stringify({
            event: 'channel:subscribe',
            data: { channel: this.options.channel },
          })
        )
        this.ready()
        resolve()
      }
      socket.onmessage = event => {
        if (this.#socket !== socket) return
        const raw = String(event.data)
        try {
          const ack = JSON.parse(raw)
          if (
            ack.event === 'channel:subscribed' &&
            ack.data?.channel === this.options.channel &&
            isChannelId(ack.data?.channelKey)
          ) {
            const first = !this.channelId
            this.channelId = ack.data.channelKey
            if (first) this.ready()
            return
          }
        } catch {
          return
        }
        this.receive(parseVoiceWebSocketMessage(raw))
      }
      socket.onerror = () => {
        if (!settled) {
          settled = true
          reject(new Error('Voice WebSocket is unreachable'))
        }
      }
      socket.onclose = () => {
        if (!settled) {
          settled = true
          reject(new Error('Voice WebSocket closed before connecting'))
        }
        if (this.#socket === socket) this.#socket = null
      }
    })
  }

  protected transmit(event: VoiceEventName, input: VoiceEventInput) {
    this.#socket?.send(buildVoiceEventFrame(this.channelId, event, input))
  }

  protected disconnect() {
    this.#closed = true
    const socket = this.#socket
    this.#socket = null
    socket?.close()
  }
}

export type VoiceNodeSessionOptions = VoiceSessionOptions & {
  resolveChannelId: (channel: string) => Promise<string>
  sendVoice: (input: SendChannelMessageInput) => Promise<void>
  subscribeVoice: (listener: ChannelVoiceListener) => () => void
}

/** Signaling through the node built into the app. */
export class VoiceNodeSession extends VoiceSession<VoiceNodeSessionOptions> {
  #unsubscribe: (() => void) | null = null
  #closed = false

  get connected() {
    return this.#unsubscribe !== null
  }

  async connect() {
    const channelId = await this.options.resolveChannelId(this.options.channel)
    if (this.#closed) throw new Error('Voice session is closed')
    if (this.connected) return
    this.channelId = channelId
    this.#unsubscribe = this.options.subscribeVoice(event =>
      this.receive(parseVoiceEvent(event))
    )
  }

  protected transmit(event: VoiceEventName, input: VoiceEventInput) {
    // A lost event is made up for by the next heartbeat or ICE retry.
    void this.options
      .sendVoice({
        channelName: this.channelId,
        signed: signVoiceEvent(this.channelId, event, input),
      })
      .catch(() => {})
  }

  protected disconnect() {
    this.#closed = true
    this.#unsubscribe?.()
    this.#unsubscribe = null
  }
}
