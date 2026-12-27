import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { VoicePeers, voiceIceServers } from '~server/src/core/voicePeers.js'
import { getAuthenticatedWebSocketUrl } from '~server/src/utils/api'
import { signChatBody } from '~/lib/chatSigning'
import { useUserStore } from '~/stores/userStore'

const VOICE_HEARTBEAT_MS = 15000
const VOICE_STALE_MS = 45000
const VOICE_RECONNECT_MS = 3000
const viteEnv = (
  import.meta as ImportMeta & {
    readonly env?: Record<string, string | undefined>
  }
).env

// 语音打洞用的 STUN 服务器（长期方案阶段 3.5）。构建时可用 VITE_STUN_URLS
// 换成自己运行的服务器，逗号分隔；默认使用公共 STUN。
const RTC_CONFIGURATION: RTCConfiguration = {
  iceServers: voiceIceServers(viteEnv?.VITE_STUN_URLS),
}

type VoiceEventName = 'join' | 'state' | 'heartbeat' | 'leave' | 'signal'
type VoiceSignalType = 'offer' | 'answer' | 'candidate'
type VoiceConnectionState =
  'new' | 'connecting' | 'connected' | 'reconnecting' | 'failed'

const VOICE_WS_EVENTS: Record<VoiceEventName, string> = {
  join: 'channel:voice:join',
  state: 'channel:voice:state',
  heartbeat: 'channel:voice:heartbeat',
  leave: 'channel:voice:leave',
  signal: 'channel:voice:signal',
}

export interface VoiceProfile {
  displayName?: string
  avatar?: string
  profileUpdatedAt?: number
}

interface VoiceSender extends VoiceProfile {
  address: string
}

interface VoiceSignal {
  type: VoiceSignalType
  sdp?: string
  candidate?: RTCIceCandidateInit
}

interface ChannelVoiceEvent {
  transport?: string
  channel?: string
  channelKey?: string
  channelId?: string
  event?: VoiceEventName
  sessionId?: string
  targetSessionId?: string
  sender?: VoiceSender
  micMuted?: boolean
  signal?: VoiceSignal
  timestamp?: number
}

export interface VoiceParticipant {
  sessionId: string
  address: string
  displayName: string
  avatar?: string
  profileUpdatedAt?: number
  micMuted: boolean
  local: boolean
  joinedAt: number
  lastSeen: number
  connectionState: VoiceConnectionState
  stream?: MediaStream
}

interface UseVoiceRoomOptions {
  isReady: boolean
  enabled: boolean
  channelName: string
  profile: VoiceProfile
}

function createVoiceSessionId() {
  return `voice-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function isOpen(ws: WebSocket | null) {
  return ws?.readyState === WebSocket.OPEN
}

function getEventChannelKey(event: ChannelVoiceEvent) {
  return event.channelKey || event.channel || event.channelId || ''
}

function getParticipantName(sender?: VoiceSender) {
  return String(sender?.displayName || sender?.address || '').trim()
}

export function useVoiceRoom({
  isReady,
  enabled,
  channelName,
  profile,
}: UseVoiceRoomOptions) {
  const identity = useUserStore(s => s.identity)
  const sessionIdRef = useRef(createVoiceSessionId())
  const wsRef = useRef<WebSocket | null>(null)
  const joinedRef = useRef(false)
  const micMutedRef = useRef(false)
  const localStreamRef = useRef<MediaStream | null>(null)
  const peersRef = useRef<VoicePeers | null>(null)
  const profileRef = useRef(profile)

  const [joined, setJoined] = useState(false)
  const [joining, setJoining] = useState(false)
  const [micMuted, setMicMuted] = useState(false)
  const [participantsBySession, setParticipantsBySession] = useState<
    Record<string, VoiceParticipant>
  >({})
  const [error, setError] = useState('')

  const localSessionId = sessionIdRef.current
  useEffect(() => {
    profileRef.current = profile
  }, [profile])

  const participants = useMemo(
    () =>
      Object.values(participantsBySession).sort((left, right) => {
        if (left.local !== right.local) return left.local ? -1 : 1
        return left.joinedAt - right.joinedAt
      }),
    [participantsBySession]
  )

  const sendVoiceEvent = useCallback(
    (event: VoiceEventName, data: Record<string, unknown> = {}) => {
      if (!channelName || !identity || !isOpen(wsRef.current)) return
      const voiceData: Record<string, unknown> = {
        kind: 'voice',
        channelId: channelName,
        event,
        id: crypto.randomUUID(),
        createdAt: Date.now(),
        author: identity.address.toLowerCase(),
        ...(event === 'signal' ? { transport: 'webrtc1' } : {}),
        sessionId: localSessionId,
        displayName: profileRef.current.displayName,
        avatar: profileRef.current.avatar,
        profileUpdatedAt: profileRef.current.profileUpdatedAt,
        micMuted: micMutedRef.current,
        ...data,
      }
      wsRef.current?.send(
        JSON.stringify({
          event: VOICE_WS_EVENTS[event],
          data: {
            channel: channelName,
            signed: signChatBody(
              JSON.parse(JSON.stringify(voiceData)),
              identity.device
            ),
          },
        })
      )
    },
    [channelName, localSessionId, identity]
  )

  const updateParticipant = useCallback(
    (
      sessionId: string,
      updater: (previous?: VoiceParticipant) => VoiceParticipant | null
    ) => {
      setParticipantsBySession(prev => {
        const nextParticipant = updater(prev[sessionId])
        if (!nextParticipant) {
          const next = { ...prev }
          delete next[sessionId]
          return next
        }
        return {
          ...prev,
          [sessionId]: nextParticipant,
        }
      })
    },
    []
  )

  const closePeer = useCallback((sessionId: string) => {
    peersRef.current?.close(sessionId)
  }, [])

  useEffect(() => {
    setError('')
    setParticipantsBySession({})
  }, [channelName])

  useEffect(() => {
    if (enabled && isReady && channelName) return
    setError('')
    setParticipantsBySession({})
  }, [channelName, enabled, isReady])

  const sendSignal = useCallback(
    (targetSessionId: string, signal: VoiceSignal) => {
      sendVoiceEvent('signal', { targetSessionId, signal })
    },
    [sendVoiceEvent]
  )

  // One set of connections per join; leaving closes them all.
  const createPeers = useCallback(
    (stream: MediaStream) =>
      new VoicePeers({
        localSessionId,
        stream,
        createPeer: () => new RTCPeerConnection(RTC_CONFIGURATION),
        sendSignal,
        onError: err => console.warn('Voice connection:', err),
        onStream: (sessionId, remote) =>
          updateParticipant(sessionId, previous =>
            previous ? { ...previous, stream: remote } : null
          ),
        onState: (sessionId, connectionState) =>
          updateParticipant(sessionId, previous =>
            previous ? { ...previous, connectionState } : null
          ),
      }),
    [localSessionId, sendSignal, updateParticipant]
  )

  const upsertRemoteParticipant = useCallback(
    (event: ChannelVoiceEvent) => {
      const sessionId = String(event.sessionId || '').trim()
      if (
        !sessionId ||
        sessionId === localSessionId ||
        !event.sender?.address
      ) {
        return null
      }

      // Our own clock: a peer whose clock is behind must not look stale.
      const now = Date.now()
      const participant: VoiceParticipant = {
        sessionId,
        address: event.sender.address,
        displayName: getParticipantName(event.sender) || sessionId,
        avatar: event.sender.avatar,
        profileUpdatedAt: event.sender.profileUpdatedAt,
        micMuted: typeof event.micMuted === 'boolean' ? event.micMuted : false,
        local: false,
        joinedAt: now,
        lastSeen: now,
        connectionState: 'new',
      }
      updateParticipant(sessionId, previous => {
        return {
          sessionId,
          address: participant.address || previous?.address || '',
          displayName:
            participant.displayName || previous?.displayName || sessionId,
          avatar: participant.avatar || previous?.avatar,
          profileUpdatedAt:
            participant.profileUpdatedAt || previous?.profileUpdatedAt,
          micMuted:
            typeof event.micMuted === 'boolean'
              ? event.micMuted
              : previous?.micMuted || false,
          local: false,
          joinedAt: previous?.joinedAt || now,
          lastSeen: now,
          connectionState: previous?.connectionState || 'new',
          stream: previous?.stream,
        }
      })
      return participant
    },
    [localSessionId, updateParticipant]
  )

  const handleVoiceEvent = useCallback(
    (rawEvent: ChannelVoiceEvent) => {
      const event = rawEvent
      if (event.event === 'signal' && event.transport !== 'webrtc1') return
      if (getEventChannelKey(event) !== channelName) return
      const sessionId = String(event.sessionId || '').trim()
      if (!sessionId || sessionId === localSessionId) return

      if (event.event === 'leave') {
        closePeer(sessionId)
        updateParticipant(sessionId, () => null)
        return
      }

      const participant = upsertRemoteParticipant(event)
      if (!participant) return

      if (joinedRef.current && event.event === 'join') {
        sendVoiceEvent('state')
      }

      if (event.event !== 'signal') {
        peersRef.current?.connect(participant.sessionId)
      } else if (event.targetSessionId === localSessionId && event.signal) {
        void peersRef.current?.handleSignal(participant.sessionId, event.signal)
      }
    },
    [
      channelName,
      closePeer,
      localSessionId,
      sendVoiceEvent,
      updateParticipant,
      upsertRemoteParticipant,
    ]
  )

  const leave = useCallback(() => {
    if (joinedRef.current) {
      sendVoiceEvent('leave')
    }
    joinedRef.current = false
    setJoined(false)
    setJoining(false)
    micMutedRef.current = false
    setMicMuted(false)
    localStreamRef.current?.getTracks().forEach(track => track.stop())
    localStreamRef.current = null
    peersRef.current?.closeAll()
    peersRef.current = null
    setParticipantsBySession(prev => {
      const next: Record<string, VoiceParticipant> = {}
      for (const participant of Object.values(prev)) {
        if (participant.local) continue
        next[participant.sessionId] = {
          ...participant,
          connectionState: 'new',
          stream: undefined,
        }
      }
      return next
    })
  }, [sendVoiceEvent])

  const join = useCallback(async () => {
    if (!enabled || !isReady || !channelName || joinedRef.current || joining) {
      return
    }
    setJoining(true)
    setError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
      localStreamRef.current = stream
      peersRef.current = createPeers(stream)
      joinedRef.current = true
      micMutedRef.current = false
      setMicMuted(false)
      setJoined(true)
      updateParticipant(localSessionId, previous => ({
        sessionId: localSessionId,
        address: 'local',
        displayName: profileRef.current.displayName || localSessionId,
        avatar: profileRef.current.avatar,
        profileUpdatedAt: profileRef.current.profileUpdatedAt,
        micMuted: false,
        local: true,
        joinedAt: previous?.joinedAt || Date.now(),
        lastSeen: Date.now(),
        connectionState: 'connected',
        stream,
      }))
      sendVoiceEvent('join', { micMuted: false })
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      leave()
    } finally {
      setJoining(false)
    }
  }, [
    channelName,
    createPeers,
    enabled,
    isReady,
    joining,
    leave,
    localSessionId,
    sendVoiceEvent,
    updateParticipant,
  ])

  const toggleMute = useCallback(() => {
    if (!joinedRef.current || !localStreamRef.current) return
    const nextMuted = !micMutedRef.current
    localStreamRef.current.getAudioTracks().forEach(track => {
      track.enabled = !nextMuted
    })
    micMutedRef.current = nextMuted
    setMicMuted(nextMuted)
    updateParticipant(localSessionId, previous =>
      previous
        ? {
            ...previous,
            micMuted: nextMuted,
            lastSeen: Date.now(),
          }
        : null
    )
    sendVoiceEvent('state', { micMuted: nextMuted })
  }, [localSessionId, sendVoiceEvent, updateParticipant])

  useEffect(() => {
    if (!enabled || !isReady || !channelName) return
    let closed = false
    let timer: number | undefined

    // Signaling has to survive a dropped connection, or a call that changes
    // networks could not be repaired.
    const reconnect = () => {
      if (!closed) timer = window.setTimeout(connect, VOICE_RECONNECT_MS)
    }

    async function connect() {
      const url = await getAuthenticatedWebSocketUrl('/ws').catch(() => '')
      if (closed) return
      if (!url) {
        reconnect()
        return
      }
      const ws = new WebSocket(url)
      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            event: 'channel:subscribe',
            data: { channel: channelName },
          })
        )
        if (joinedRef.current) sendVoiceEvent('join')
      }
      ws.onmessage = event => {
        try {
          const payload = JSON.parse(event.data)
          if (payload.event === 'channel:voice') {
            handleVoiceEvent(payload.data as ChannelVoiceEvent)
          }
        } catch {}
      }
      ws.onerror = () => ws.close()
      ws.onclose = () => {
        if (wsRef.current !== ws) return
        wsRef.current = null
        reconnect()
      }
      wsRef.current = ws
    }

    void connect()
    return () => {
      closed = true
      window.clearTimeout(timer)
      leave()
      wsRef.current?.close()
      wsRef.current = null
    }
  }, [channelName, enabled, handleVoiceEvent, isReady, leave, sendVoiceEvent])

  useEffect(() => {
    if (!joined) return
    participants.forEach(participant => {
      if (!participant.local) peersRef.current?.connect(participant.sessionId)
    })
  }, [joined, participants])

  useEffect(() => {
    if (!joined) return
    const timer = window.setInterval(() => peersRef.current?.tick(), 1000)
    const onOnline = () => peersRef.current?.restart()
    window.addEventListener('online', onOnline)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('online', onOnline)
    }
  }, [joined])

  useEffect(() => {
    if (!joined) return
    const timer = window.setInterval(() => {
      sendVoiceEvent('heartbeat')
      updateParticipant(localSessionId, previous =>
        previous
          ? {
              ...previous,
              lastSeen: Date.now(),
            }
          : null
      )
    }, VOICE_HEARTBEAT_MS)
    return () => window.clearInterval(timer)
  }, [joined, localSessionId, sendVoiceEvent, updateParticipant])

  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now()
      setParticipantsBySession(prev => {
        let changed = false
        const next: Record<string, VoiceParticipant> = {}
        for (const participant of Object.values(prev)) {
          if (
            !participant.local &&
            now - participant.lastSeen > VOICE_STALE_MS
          ) {
            closePeer(participant.sessionId)
            changed = true
            continue
          }
          next[participant.sessionId] = participant
        }
        return changed ? next : prev
      })
    }, VOICE_HEARTBEAT_MS)
    return () => window.clearInterval(timer)
  }, [closePeer])

  return {
    error,
    joined,
    joining,
    localSessionId,
    micMuted,
    participants,
    join,
    leave,
    toggleMute,
  }
}
