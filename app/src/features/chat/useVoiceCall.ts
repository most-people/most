import { useCallback, useEffect, useRef, useState } from 'react'
import {
  VoicePeers,
  type VoicePeerState,
} from '../../../../server/src/core/voicePeers.js'
import {
  createVoiceRoomState,
  pruneVoiceRoom,
  reduceVoiceEvent,
  VoiceNodeSession,
  VoiceWebSocketSession,
  type VoiceRoomState,
  type VoiceSession,
} from '../../chat/voiceProtocol'
import { useI18n } from '../../i18n'
import type { MobileIdentity, MostBoxMobileCore } from '../../mobileCore/types'
import {
  getVoiceMedia,
  requestCallNotificationPermission,
  voiceCallService,
  type VoiceStream,
} from './voiceMedia'

type UseVoiceCallOptions = {
  channel: string
  identity: MobileIdentity | null
  localMode: boolean
  endpoint: string
  invite: string
  client: Pick<MostBoxMobileCore, 'sendChannelVoice' | 'subscribeChannelVoice'>
  resolveChannelId: (channel: string) => Promise<string>
}

type VoiceAudio = { speaker: boolean; headset: boolean; interrupted: boolean }

const INITIAL_AUDIO: VoiceAudio = {
  speaker: true,
  headset: false,
  interrupted: false,
}

type ActiveCall = {
  session: VoiceSession
  peers: VoicePeers
  stream: VoiceStream
  remote: Map<string, VoiceStream>
}

function setEnabled(stream: VoiceStream, enabled: boolean) {
  for (const track of stream.getAudioTracks()) track.enabled = enabled
}

/** The voice room of the open channel (docs/protocol/v2/voice.md). */
export function useVoiceCall({
  channel,
  identity,
  localMode,
  endpoint,
  invite,
  client,
  resolveChannelId,
}: UseVoiceCallOptions) {
  const { t } = useI18n()
  const sessionRef = useRef<VoiceSession | null>(null)
  const callRef = useRef<ActiveCall | null>(null)
  const joiningRef = useRef(false)
  const roomRef = useRef<VoiceRoomState | null>(null)
  const mutedRef = useRef(false)
  const audioRef = useRef(INITIAL_AUDIO)
  const resolveRef = useRef(resolveChannelId)
  resolveRef.current = resolveChannelId

  const [room, setRoomState] = useState<VoiceRoomState | null>(null)
  const [connections, setConnections] = useState<
    Record<string, VoicePeerState>
  >({})
  const [joined, setJoined] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const [muted, setMuted] = useState(false)
  const [audio, setAudio] = useState(INITIAL_AUDIO)
  const [error, setError] = useState('')

  const setRoom = useCallback((next: VoiceRoomState | null) => {
    if (roomRef.current === next) return
    roomRef.current = next
    setRoomState(next)
  }, [])

  // While another app or a phone call has the audio, nothing is sent or heard.
  const applyAudio = useCallback(() => {
    const call = callRef.current
    if (!call) return
    const { interrupted } = audioRef.current
    const silent = mutedRef.current || interrupted
    setEnabled(call.stream, !silent)
    for (const stream of call.remote.values()) setEnabled(stream, !interrupted)
    call.session.setMuted(silent)
  }, [])

  const leave = useCallback(() => {
    const call = callRef.current
    if (!call) return
    callRef.current = null
    call.session.leave()
    call.peers.closeAll()
    for (const track of call.stream.getTracks()) track.stop()
    call.stream.release()
    void voiceCallService?.stop().catch(() => {})
    mutedRef.current = false
    audioRef.current = INITIAL_AUDIO
    setJoined(false)
    setMuted(false)
    setAudio(INITIAL_AUDIO)
    setConnections({})
  }, [])

  const tick = useCallback(() => {
    sessionRef.current?.tick()
    const call = callRef.current
    call?.peers.tick()
    const current = roomRef.current
    if (!current) return
    const next = pruneVoiceRoom(current)
    if (next === current) return
    for (const sessionId of Object.keys(current.participants)) {
      if (!next.participants[sessionId]) call?.peers.close(sessionId)
    }
    setRoom(next)
  }, [setRoom])

  useEffect(() => {
    setError('')
    setRoom(null)
    if (!channel || !identity || (!localMode && !endpoint)) return
    const options = {
      identity,
      channel,
      profile: { displayName: identity.username },
      onEvent: (event: Parameters<typeof reduceVoiceEvent>[1]) => {
        if (event.sessionId === session.sessionId) return
        const call = callRef.current
        setRoom(
          reduceVoiceEvent(
            roomRef.current || createVoiceRoomState(channel),
            event,
            session.sessionId
          )
        )
        if (!call) return
        if (event.event === 'leave') {
          call.peers.close(event.sessionId)
          call.remote.delete(event.sessionId)
        } else if (event.event === 'signal') {
          if (event.targetSessionId === session.sessionId && event.signal)
            void call.peers.handleSignal(event.sessionId, event.signal)
        } else {
          if (event.event === 'join') session.announce()
          call.peers.connect(event.sessionId)
        }
      },
    }
    const session: VoiceSession = localMode
      ? new VoiceNodeSession({
          ...options,
          resolveChannelId: name => resolveRef.current(name),
          sendVoice: async input => client.sendChannelVoice?.(input),
          subscribeVoice: listener =>
            client.subscribeChannelVoice?.(listener) || (() => {}),
        })
      : new VoiceWebSocketSession({ ...options, baseUrl: endpoint, invite })
    sessionRef.current = session
    setRoom(
      createVoiceRoomState(channel, session.sessionId, identity.address, {
        displayName: identity.username,
      })
    )
    // Listening before joining shows who is already in the call.
    void session.connect().catch(() => {})
    const timer = setInterval(tick, 1000)
    return () => {
      clearInterval(timer)
      leave()
      session.close()
      if (sessionRef.current === session) sessionRef.current = null
    }
  }, [
    channel,
    client,
    endpoint,
    identity,
    invite,
    leave,
    localMode,
    setRoom,
    tick,
  ])

  useEffect(() => {
    if (!voiceCallService) return
    const subscriptions = [
      // JavaScript timers stop in the background; this keeps the call going.
      voiceCallService.addListener('tick', () => {
        if (callRef.current) tick()
      }),
      voiceCallService.addListener('hangup', leave),
      voiceCallService.addListener('audio', next => {
        if (!callRef.current && !joiningRef.current) return
        const changed = next.interrupted !== audioRef.current.interrupted
        audioRef.current = next
        setAudio(next)
        if (changed) applyAudio()
      }),
    ]
    return () => {
      for (const subscription of subscriptions) subscription.remove()
    }
  }, [applyAudio, leave, tick])

  const join = useCallback(async () => {
    const session = sessionRef.current
    if (!session || callRef.current || joiningRef.current) return
    const media = getVoiceMedia()
    if (!media) {
      setError(t('chat.voiceUnsupported'))
      return
    }
    joiningRef.current = true
    setError('')
    setConnecting(true)
    let stream: VoiceStream | undefined
    let failure = t('chat.voiceMicrophoneDenied')
    try {
      stream = await media.getMicrophone()
      failure = t('chat.voiceFailed')
      await requestCallNotificationPermission()
      await voiceCallService?.start(
        t('chat.voiceRoom'),
        t('chat.voiceNotification'),
        t('chat.voiceLeave')
      )
      await session.connect()
      if (sessionRef.current !== session) throw new Error('Channel changed')
      const remote = new Map<string, VoiceStream>()
      const local = stream
      const peers = new VoicePeers({
        localSessionId: session.sessionId,
        stream: local,
        createPeer: media.createPeer,
        sendSignal: (sessionId, signal) =>
          session.sendSignal(sessionId, signal),
        onError: err => console.warn('Voice connection:', err),
        // The library plays remote audio by itself.
        onStream: (sessionId, value: VoiceStream) => {
          remote.set(sessionId, value)
          setEnabled(value, !audioRef.current.interrupted)
        },
        onState: (sessionId, state) =>
          setConnections(current => ({ ...current, [sessionId]: state })),
      })
      callRef.current = { session, peers, stream: local, remote }
      await session.join()
      setJoined(true)
      if (audioRef.current.interrupted) applyAudio()
      for (const item of Object.values(roomRef.current?.participants || {})) {
        if (!item.local) peers.connect(item.sessionId)
      }
    } catch {
      if (callRef.current) leave()
      else {
        for (const track of stream?.getTracks() || []) track.stop()
        stream?.release()
        void voiceCallService?.stop().catch(() => {})
      }
      if (sessionRef.current === session) setError(failure)
    } finally {
      joiningRef.current = false
      setConnecting(false)
    }
  }, [applyAudio, leave, t])

  const toggleMute = useCallback(() => {
    if (!callRef.current) return
    // After an interruption the same button takes the audio back.
    if (audioRef.current.interrupted) {
      voiceCallService?.resume()
      return
    }
    mutedRef.current = !mutedRef.current
    setMuted(mutedRef.current)
    applyAudio()
  }, [applyAudio])

  const toggleSpeaker = useCallback(() => {
    voiceCallService?.setSpeaker(!audioRef.current.speaker)
  }, [])

  const participants = Object.values(room?.participants || {})
    .filter(item => joined || !item.local)
    .map(item => ({
      ...item,
      micMuted: item.local ? muted || audio.interrupted : item.micMuted,
      connection: item.local ? null : connections[item.sessionId] || null,
    }))

  return {
    participants,
    joined,
    connecting,
    muted,
    interrupted: audio.interrupted,
    speaker: audio.speaker,
    headset: audio.headset,
    canChooseSpeaker: voiceCallService !== null,
    error,
    join,
    leave,
    toggleMute,
    toggleSpeaker,
  }
}
