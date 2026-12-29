import {
  ActivityIndicator,
  AppState,
  BackHandler,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  type TextInput,
  View,
} from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import * as Clipboard from 'expo-clipboard'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react'
import {
  ArrowLeft,
  Camera,
  Copy,
  Forward,
  Image as ImageIcon,
  Ear,
  FileText,
  Headphones,
  Volume2,
  Keyboard as KeyboardIcon,
  MessageCircle,
  Minimize2,
  MoreHorizontal,
  UserRound,
  Mic,
  MicOff,
  PhoneCall,
  PhoneOff,
  Plus,
  Search,
  Smile,
  X,
} from 'lucide-react-native'
import {
  getDraftMentions,
  getMentionSuggestions,
  getMentionTargets,
  getMessageParts,
  insertMention,
  type MentionTarget,
} from './mentionModel'
import {
  getBlockedAuthorKey,
  isBlockedAuthor,
} from '../../../../server/src/core/chatBlocks.js'
import { toShareableAttachment } from '../../../../server/src/core/chatReport.js'
import { BubbleMenu } from './BubbleMenu'
import type { Rect } from './bubbleMenuPosition'
import { ForwardSheet, type ForwardAttempt } from './ForwardSheet'
import { PersonCard, type Person } from './PersonCard'
import { getMentionTrigger } from '../../../../server/src/core/chatMentions.js'
import { getRandomValues } from 'expo-crypto'
import { getChannelMembers, withDistinctLabels } from './memberModel'
import {
  createRandomChannelId,
  isChannelCredential,
  parseChatChannelInput,
} from '../../../../server/src/core/chatRoom.js'
import {
  ChatApiClient,
  createClientMessageId,
  getChatErrorMessage,
  getChatMessageKey,
  isOwnChatMessage,
  mergeChatMessages,
  normalizeChatChannel,
  type ChatAttachment,
  type ChatMention,
  type ChatMessage,
} from '../../chat/chatProtocol'
import {
  buildMessageBody,
  isChannelId,
  signChatBody,
  type SignedEnvelope,
} from '../../chat/chatSigning'
import { ChatWebSocketSession } from '../../chat/chatWebSocket'
import type {
  MobileCoreSnapshot,
  MobileIdentity,
  MobileChannelPresence,
  MobileMemberProfile,
  MobileChannelMessage,
  SendChannelMessageInput,
  MostBoxMobileCore,
  MobileHolding,
} from '../../mobileCore/types'
import {
  formatAttachmentSize,
  getAttachmentState,
  getMessageAttachment,
  shouldAutoReceiveAttachment,
} from './attachmentModel'
import { useI18n } from '../../i18n'
import {
  BottomSheetCard,
  IconButton,
  MostButton,
  MostTextInput,
  getGlassSurfaceStyle,
} from '../../ui/components'
import { FeedbackModalHost, useFeedback } from '../../ui/feedback'
import { useMostBoxTheme } from '../../ui/theme'
import { ConnectionStatusBar } from '../../ui/ConnectionStatusBar'

import {
  addJoinedChannel,
  getJoinedChannels,
  shouldShowMessageTime,
  getConversationDraft,
  getConversationSummaries,
  getRemainingHiddenConversations,
  markConversationRead,
  setConversationDraft,
  clearSentDraft,
  blockAuthor,
  unblockAuthor,
  withoutBlockedMessages,
  withoutBlockedChannelMessages,
  channelDisplayName,
  channelLabel,
  type JoinedChannel,
} from './conversationModel'
import {
  loadHiddenConversations,
  saveHiddenConversations,
} from './conversationStorage'
import { useConversationState } from './useConversationState'
import { PRODUCT_PROFILE } from '../../product/productProfile'
import { ChatImagePreview } from './ChatImagePreview'
import { VoiceMessageRecorder } from './VoiceMessageRecorder'
import { VoiceAudioPlayer } from './VoiceAudioPlayer'
import type { VoiceRecording } from './voiceRecordingSession'
import { useChatNotifications } from './useChatNotifications'
import { useVoiceCall } from './useVoiceCall'
import { ChannelShareSheet } from './ChannelShareSheet'
import { DeviceCertNotice } from '../../ui/DeviceCertNotice'
import { ChatAvatar } from './ChatAvatar'

const VOICE_CONNECTION_LABELS = {
  connecting: 'chat.voiceConnecting',
  connected: 'chat.voiceConnected',
  reconnecting: 'chat.voiceReconnecting',
  failed: 'chat.voiceNotDirect',
} as const

/** Only the newest messages receive on their own, not the whole history. */
const AUTO_RECEIVE_RECENT = 50

const CHAT_EMOJIS = [
  '😀',
  '😃',
  '😄',
  '😁',
  '😆',
  '😅',
  '😂',
  '🤣',
  '😊',
  '🙂',
  '😉',
  '😍',
  '🥰',
  '😘',
  '😋',
  '😎',
  '🤔',
  '🤭',
  '🤫',
  '🫡',
  '🙃',
  '😏',
  '😌',
  '😴',
  '🥺',
  '🥹',
  '😢',
  '😭',
  '😤',
  '😠',
  '😡',
  '🤯',
  '😱',
  '😳',
  '😬',
  '🙄',
  '😮',
  '😯',
  '🤗',
  '🤩',
  '🤓',
  '🥳',
  '🤪',
  '😜',
  '😇',
  '🤐',
  '🤒',
  '🤧',
  '👍',
  '👎',
  '👏',
  '🙌',
  '🤝',
  '🙏',
  '💪',
  '✌️',
  '👌',
  '🤞',
  '🤟',
  '🤘',
  '👋',
  '🫶',
  '👀',
  '💯',
  '❤️',
  '🧡',
  '💛',
  '💚',
  '💙',
  '💜',
  '💕',
  '💔',
  '🎉',
  '🎊',
  '🎂',
  '🎁',
  '🎈',
  '✨',
  '🌟',
  '🔥',
  '🌹',
  '🌻',
  '🍀',
  '🌈',
  '☀️',
  '🌙',
  '🐱',
  '🐶',
  '🍎',
  '🍉',
  '🍔',
  '🍰',
  '☕',
  '🍵',
  '🍻',
  '🥂',
]

function updateChatRoute(channel = '') {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return
  const path = channel ? `/chat#${encodeURIComponent(channel)}` : '/chat'
  window.history.pushState({}, '', path)
  window.dispatchEvent(new Event('most-route-change'))
}

function getInitialChatRoute() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return ''
  if (window.location.pathname !== '/chat') return ''
  return normalizeChatChannel(decodeURIComponent(window.location.hash.slice(1)))
}

type ChatBridge = MostBoxMobileCore & {
  getIdentity?: () => MobileIdentity | null
  getNodeHistory?: () => Array<{
    url: string
    invite: string
    current?: boolean
  }>
  listChannels?: () => Promise<
    Array<{
      channelKey?: string
      channelId?: string
      name?: string
      peerCount?: number
    }>
  >
  createChannel?: (input: { name: string; type?: string }) => Promise<unknown>
  sendChannelMessage?: (
    input: SendChannelMessageInput
  ) => Promise<MobileChannelMessage>
}

export type ChatScreenProps = {
  client: MostBoxMobileCore
  snapshot: MobileCoreSnapshot
  openChannelRequest?: { channel: string; token: number } | null
  onDetailChange?: (open: boolean) => void
  onOpenNode?: () => void
  onSignIn?: () => void
  active?: boolean
  joinRequest?: number
  onUnreadChange?: (count: number) => void
  notificationsEnabled: boolean
  onOpenNotification: (channel: string) => void
  channels: JoinedChannel[]
  onChannelsChange: Dispatch<SetStateAction<JoinedChannel[]>>
  onPublishAttachment: (
    source?: 'file' | 'photos' | 'camera'
  ) => Promise<ChatAttachment | null>
  /** Opens the paste-a-link sheet, for people who came for one file. */
  onReceiveFile: () => void
  onReceiveAttachment: (attachment: ChatAttachment) => void
  /** Receives a small image or voice message without asking. */
  onAutoReceiveAttachment?: (attachment: ChatAttachment) => void
  onPublishVoiceMessage: (recording: VoiceRecording) => Promise<ChatAttachment>
  onOpenAttachment: (holding: MobileHolding) => void | Promise<void>
  onSaveAttachment: (holding: MobileHolding) => void | Promise<void>
}

const MEMBER_REFRESH_MS = 10_000

export function ChatScreen({
  client,
  snapshot,
  openChannelRequest,
  onDetailChange,
  onOpenNode,
  onSignIn,
  active = true,
  joinRequest = 0,
  onUnreadChange,
  notificationsEnabled,
  onOpenNotification,
  onChannelsChange,
  channels,
  onPublishAttachment,
  onPublishVoiceMessage,
  onReceiveFile,
  onReceiveAttachment,
  onAutoReceiveAttachment,
  onOpenAttachment,
  onSaveAttachment,
}: ChatScreenProps) {
  const { t, formatMessageTime, locale } = useI18n()
  const insets = useSafeAreaInsets()
  const theme = useMostBoxTheme()
  const [draftHeight, setDraftHeight] = useState(42)
  const [draftWidth, setDraftWidth] = useState(0)
  const draftInputRef = useRef<TextInput>(null)
  const pendingCaretRef = useRef<number | null>(null)
  const [draftCaret, setDraftCaret] = useState(0)
  const [memberProfiles, setMemberProfiles] = useState<{
    channel: string
    items: MobileMemberProfile[]
    presence: MobileChannelPresence[]
    failed: boolean
  }>({ channel: '', items: [], presence: [], failed: false })
  const styles = chatStyles(theme, draftHeight)
  const { alert, toast } = useFeedback()
  const bridge = client as ChatBridge
  const localMode = snapshot.node.mode !== 'remote'
  const endpoint = snapshot.node.endpoint || ''
  const identity = bridge.getIdentity?.() || null
  const invite =
    bridge.getNodeHistory?.().find(item => item.current)?.invite ||
    bridge.getNodeHistory?.()[0]?.invite ||
    ''
  const api = useMemo(
    () =>
      endpoint
        ? new ChatApiClient({ baseUrl: endpoint, invite, identity })
        : null,
    [endpoint, invite, identity]
  )
  const socketRef = useRef<ChatWebSocketSession | null>(null)
  const lastOpenChannelTokenRef = useRef<number | null>(null)
  const lastJoinRequestRef = useRef(0)
  const loadRequestRef = useRef(0)
  const selectedChannelRef = useRef('')
  const messageListRef = useRef<FlatList<ChatMessage>>(null)
  const messagesCardRef = useRef<View>(null)
  const bubbleRefs = useRef(new Map<string, View>())
  const [messageMenu, setMessageMenu] = useState<{
    message: ChatMessage
    bubble: Rect
  } | null>(null)
  const [forwarding, setForwarding] = useState<ChatMessage | null>(null)
  const [shownPerson, setShownPerson] = useState<Person | null>(null)
  const historyCursorRef = useRef<string | null>(null)
  const historyRequestRef = useRef(false)
  const textAttemptsRef = useRef(
    new Map<
      string,
      { content: string; clientMessageId: string; signed?: SignedEnvelope }
    >()
  )
  const voiceAttemptRef = useRef<{
    scope: string
    channel: string
    uri: string
    clientMessageId: string
    attachment?: ChatAttachment
    signed?: SignedEnvelope
  } | null>(null)
  const channelIdsRef = useRef(new Map<string, string>())
  const [channelInput, setChannelInput] = useState('')
  const [randomIdFailed, setRandomIdFailed] = useState(false)
  const [joinSheetOpen, setJoinSheetOpen] = useState(false)
  const [shareRequest, setShareRequest] = useState<{
    scope: string
    name: string
  } | null>(null)
  const [channel, setChannel] = useState('')
  const [chatOpen, setChatOpen] = useState(() => Boolean(getInitialChatRoute()))
  const setChannels = onChannelsChange
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [search, setSearch] = useState('')
  const [foreground, setForeground] = useState(
    AppState.currentState === 'active'
  )
  const [loading, setLoading] = useState(false)
  const [loadingHistory, setLoadingHistory] = useState(false)
  const [hasOlderMessages, setHasOlderMessages] = useState(false)
  const [nearLatest, setNearLatest] = useState(true)
  const [connectedSocket, setConnectedSocket] =
    useState<ChatWebSocketSession | null>(null)
  const chatConnected = Boolean(connectedSocket)
  const leaveSocketPresenceRef = useRef<(() => void) | undefined>(undefined)
  const [sending, setSending] = useState(false)
  const [channelPeers, setChannelPeers] = useState<number | null>(null)
  const [peerMap, setPeerMap] = useState<Record<string, number>>({})
  const [callSheetOpen, setCallSheetOpen] = useState(false)
  const [actionSheetOpen, setActionSheetOpen] = useState(false)
  // iOS：弹层关闭动画未结束就弹出系统相册/相机会失败且 Promise 不返回，
  // 所以等 Modal onDismiss 后再执行。
  const pendingSheetActionRef = useRef<(() => void) | null>(null)
  const [emojiOpen, setEmojiOpen] = useState(false)
  const [composerMode, setComposerMode] = useState<'keyboard' | 'voice'>(
    'keyboard'
  )
  const [playingMessageKey, setPlayingMessageKey] = useState('')
  const [voiceRecordingActive, setVoiceRecordingActive] = useState(false)
  const conversationScope = `${localMode ? snapshot.node.storagePath : endpoint}:${identity?.address || snapshot.node.userAddress || 'local'}`
  const sharingChannel =
    shareRequest?.scope === conversationScope
      ? channels.find(item => item.name === shareRequest.name)
      : undefined
  const scopeRef = useRef(conversationScope)
  scopeRef.current = conversationScope
  const conversation = useConversationState(conversationScope, () =>
    toast(t('chat.stateSaveFailed'), 'error')
  )
  const draft = getConversationDraft(conversation.state, channel)
  const setDraft = (value: string) =>
    conversation.update(state => setConversationDraft(state, channel, value))
  const [inbox, setInbox] = useState<{
    scope: string
    messages: Record<string, ChatMessage[]>
  } | null>(null)
  const channelNames = channels
    .map(item => item.name)
    .sort()
    .join('\n')
  const inboxMessages = inbox?.scope === conversationScope ? inbox.messages : {}
  const blockedAuthors = conversation.state.blocked
  const loadedChannelMessages: Record<string, ChatMessage[]> = localMode
    ? { ...inboxMessages, ...snapshot.channelMessages }
    : inboxMessages
  const channelMessages = withoutBlockedChannelMessages(
    loadedChannelMessages,
    blockedAuthors
  )
  const [hiddenState, setHiddenState] = useState<{
    scope: string
    channels: string[]
  } | null>(null)
  const hiddenChannels =
    hiddenState?.scope === conversationScope
      ? getRemainingHiddenConversations(
          hiddenState.channels,
          channelMessages,
          conversation.state,
          identity?.address || snapshot.node.userAddress || ''
        )
      : []
  const visibleChannels =
    hiddenState?.scope === conversationScope
      ? getConversationSummaries(
          channels,
          channelMessages,
          conversation.state,
          identity?.address || snapshot.node.userAddress || '',
          hiddenChannels,
          search
        )
      : []
  const visibleMessages = useMemo(
    () =>
      withoutBlockedMessages(messages, blockedAuthors)
        .filter(message => message.type !== 'system')
        .reverse(),
    [messages, blockedAuthors]
  )
  const ownAddress = identity?.address || snapshot.node.userAddress || ''
  const latestOwnMessage = useMemo(
    () =>
      visibleMessages.find(message => isOwnChatMessage(message, ownAddress)),
    [visibleMessages, ownAddress]
  )
  // Small images and voice in the open conversation arrive without a tap,
  // newest first; each CID is tried once per session, a failure waits for
  // the user's retry.
  const autoReceivedCids = useRef(new Set<string>())
  useEffect(() => {
    if (!active || !onAutoReceiveAttachment) return
    for (const message of visibleMessages.slice(0, AUTO_RECEIVE_RECENT)) {
      const attachment = getMessageAttachment(message)
      if (!attachment || autoReceivedCids.current.has(attachment.cid)) continue
      const state = getAttachmentState(
        attachment.cid,
        snapshot.holdings,
        snapshot.transfers
      )
      if (!shouldAutoReceiveAttachment(attachment, state)) continue
      autoReceivedCids.current.add(attachment.cid)
      onAutoReceiveAttachment(attachment)
    }
  }, [
    active,
    onAutoReceiveAttachment,
    snapshot.holdings,
    snapshot.transfers,
    visibleMessages,
  ])
  useChatNotifications({
    scope: conversationScope,
    channels,
    messages: channelMessages,
    ownAddress: identity?.address || snapshot.node.userAddress || '',
    hidden: hiddenChannels,
    enabled: notificationsEnabled,
    ready:
      conversation.ready &&
      hiddenState?.scope === conversationScope &&
      snapshot.node.status === 'ready',
    onOpen: onOpenNotification,
  })
  const totalUnread =
    hiddenState?.scope === conversationScope && conversation.ready
      ? getConversationSummaries(
          channels,
          channelMessages,
          conversation.state,
          identity?.address || snapshot.node.userAddress || '',
          hiddenChannels
        ).reduce((total, item) => total + item.unread, 0)
      : 0
  useEffect(() => {
    onUnreadChange?.(totalUnread)
  }, [totalUnread, onUnreadChange])

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state =>
      setForeground(state === 'active')
    )
    return () => subscription.remove()
  }, [])

  useEffect(() => {
    loadRequestRef.current += 1
    textAttemptsRef.current.clear()
    voiceAttemptRef.current = null
    selectedChannelRef.current = ''
    setChannel('')
    setMessages([])
    setChatOpen(Boolean(getInitialChatRoute()))
    setLoading(false)
    setSending(false)
    setInbox(null)
    setJoinSheetOpen(false)
  }, [conversationScope])

  const rememberMessages = useCallback(
    (name: string, items: ChatMessage[]) => {
      if (scopeRef.current !== conversationScope) return
      setInbox(current => ({
        scope: conversationScope,
        messages: {
          ...(current?.scope === conversationScope ? current.messages : {}),
          [name]: mergeChatMessages(
            current?.scope === conversationScope &&
              Object.hasOwn(current.messages, name)
              ? current.messages[name]
              : [],
            items
          ).slice(-100),
        },
      }))
    },
    [conversationScope]
  )

  useEffect(() => {
    if (snapshot.node.status !== 'ready' || (!localMode && !api)) return
    let running = true
    const names = channelNames ? channelNames.split('\n') : []
    const refresh = async (name: string) => {
      try {
        const items = localMode
          ? await bridge.getChannelMessages?.(name)
          : (await api?.getHistory(name, { limit: 100 }))?.messages
        if (!running || !items) return
        rememberMessages(name, items)
        if (selectedChannelRef.current === name)
          setMessages(current => mergeChatMessages(current, items))
      } catch {
        // Opening the channel provides visible retry feedback.
      }
    }
    if (localMode) {
      void (async () => {
        for (const name of names) {
          if (!running) break
          await refresh(name)
        }
      })()
      return () => {
        running = false
      }
    }
    const session = new ChatWebSocketSession({
      baseUrl: endpoint,
      invite,
      identity,
      onConnectionChange: connected => {
        if (running && scopeRef.current === conversationScope)
          setConnectedSocket(connected ? session : null)
      },
      onEvent: event => {
        if (!running) return
        const name = normalizeChatChannel(event.channel)
        if (event.event === 'channel:subscribed') void refresh(name)
        else {
          rememberMessages(name, [event.message])
          if (selectedChannelRef.current === name)
            setMessages(current => mergeChatMessages(current, [event.message]))
        }
      },
    })
    socketRef.current = session
    for (const name of names) void session.subscribe(name).catch(() => {})
    return () => {
      running = false
      leaveSocketPresenceRef.current?.()
      session.close()
      setConnectedSocket(null)
      if (socketRef.current === session) socketRef.current = null
    }
  }, [
    api,
    bridge,
    channelNames,
    endpoint,
    identity,
    invite,
    localMode,
    rememberMessages,
    snapshot.node.status,
  ])

  const certNotice = (
    <DeviceCertNotice
      expiresAt={snapshot.node.deviceCertExpiresAt}
      renewAt={snapshot.node.deviceCertRenewAt}
      onPress={onSignIn}
    />
  )

  const connectionNotice = (
    <>
      <ConnectionStatusBar
        flush
        node={snapshot.node}
        chatConnected={localMode || chatConnected}
        hasChannels={Boolean(channelNames)}
        onPress={onOpenNode}
      />
      {certNotice}
    </>
  )

  const detailNotice = (
    <>
      <ConnectionStatusBar
        node={snapshot.node}
        chatConnected={localMode || chatConnected}
        hasChannels={Boolean(channelNames)}
        onPress={onOpenNode}
        compact
        channelPeers={channelPeers}
      />
      {certNotice}
    </>
  )

  useEffect(() => {
    if (!active || chatOpen || snapshot.node.status !== 'ready') return
    if (!api && !localMode) return
    let alive = true
    const refresh = () => {
      const request = localMode
        ? bridge.listChannels?.() || Promise.resolve([])
        : api?.listChannels() || Promise.resolve([])
      void request
        .then(items => {
          if (!alive) return
          const next: Record<string, number> = {}
          for (const item of items as Array<Record<string, unknown>>) {
            if (typeof item.peerCount !== 'number') continue
            // 会话列表以 channelKey 作为内部标识，而接口的 name 是 handle；
            // 两种标识都写入，列表按会话名或 handle 都能命中在线状态。
            for (const raw of [item.channelKey, item.channelId, item.name]) {
              if (typeof raw !== 'string' || !raw) continue
              const key = normalizeChatChannel(raw)
              if (key) next[key] = item.peerCount
            }
          }
          setPeerMap(next)
        })
        .catch(() => {})
    }
    refresh()
    const timer = setInterval(refresh, 10000)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [active, api, bridge, chatOpen, localMode, snapshot.node.status])

  useEffect(() => {
    setChannelPeers(null)
    if (!chatOpen || !channel || snapshot.node.status !== 'ready') return
    if (!api && !localMode) return
    let active = true
    const refresh = () => {
      const request = localMode
        ? bridge.listChannels?.() || Promise.resolve([])
        : api?.listChannels() || Promise.resolve([])
      void request
        .then(items => {
          if (!active) return
          const wanted = normalizeChatChannel(channel)
          const item = (items as Array<Record<string, unknown>>).find(
            value =>
              normalizeChatChannel(String(value.name || '')) === wanted ||
              value.channelKey === channel
          )
          if (item && typeof item.peerCount === 'number')
            setChannelPeers(item.peerCount)
        })
        .catch(() => {})
    }
    refresh()
    const timer = setInterval(refresh, 8000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [api, bridge, channel, chatOpen, localMode, snapshot.node.status])

  useEffect(() => {
    if (
      !conversation.ready ||
      hiddenState?.scope !== conversationScope ||
      hiddenChannels.length === hiddenState.channels.length
    )
      return
    const scope = conversationScope
    setHiddenState(current =>
      current === hiddenState ? { scope, channels: hiddenChannels } : current
    )
    void saveHiddenConversations(scope, hiddenChannels).catch(() => {
      if (scopeRef.current === scope) toast(t('chat.deleteFailed'), 'error')
    })
  }, [
    conversation.ready,
    conversationScope,
    hiddenState,
    hiddenChannels,
    t,
    toast,
  ])

  useEffect(() => {
    if (!conversation.ready) return
    conversation.update(state => {
      let next = state
      for (const item of channels) {
        if (!Object.hasOwn(channelMessages, item.name)) continue
        if (
          !Object.hasOwn(next.readAt, item.name) ||
          (active &&
            foreground &&
            chatOpen &&
            channel === item.name &&
            nearLatest &&
            !loading)
        )
          next = markConversationRead(
            next,
            item.name,
            channelMessages[item.name]
          )
      }
      return next
    })
  }, [
    active,
    foreground,
    chatOpen,
    channel,
    channelMessages,
    channels,
    conversation.ready,
    conversation.update,
    loading,
    nearLatest,
  ])

  useEffect(() => {
    let active = true
    void loadHiddenConversations(conversationScope).then(channels => {
      if (active) setHiddenState({ scope: conversationScope, channels })
    })
    return () => {
      active = false
    }
  }, [conversationScope])

  useEffect(() => {
    if (localMode && snapshot.node.status === 'ready')
      setChannels(getJoinedChannels(snapshot.channels || []))
  }, [localMode, snapshot.channels, snapshot.node.status, setChannels])

  const deleteConversation = async (name: string) => {
    const scope = conversationScope
    const history = Object.hasOwn(channelMessages, name)
      ? channelMessages[name]
      : []
    try {
      await saveHiddenConversations(scope, [
        ...new Set([...hiddenChannels, name]),
      ])
      if (scopeRef.current !== scope) return
      conversation.update(state => markConversationRead(state, name, history))
      conversation.flush()
      setHiddenState({
        scope,
        channels: [...new Set([...hiddenChannels, name])],
      })
    } catch {
      if (scopeRef.current === scope) toast(t('chat.deleteFailed'), 'error')
    }
  }

  const togglePinned = async (name: string, pinned: boolean) => {
    try {
      if (localMode) {
        if (!bridge.setChannelPinned)
          throw new Error(t('contacts.actionUnavailable'))
        await bridge.setChannelPinned({ channelName: name, pinned })
      } else {
        if (!api) throw new Error(t('contacts.actionUnavailable'))
        await api.setChannelPinned(name, pinned)
      }
      setChannels(current =>
        current.map(item => (item.name === name ? { ...item, pinned } : item))
      )
    } catch (error) {
      toast(
        getChatErrorMessage(
          error,
          t('contacts.actionUnavailable'),
          t('chat.requestTimedOut')
        ),
        'error'
      )
    }
  }

  const showConversationMenu = (name: string) => {
    const current = channels.find(item => item.name === name)
    alert(
      current ? channelDisplayName(current) : `#${name}`,
      t('chat.deleteConversationHint'),
      [
        {
          text: t('chat.channelInfo'),
          onPress: () => setShareRequest({ scope: conversationScope, name }),
        },
        ...(current
          ? [
              {
                text: t(current.pinned ? 'contacts.unpin' : 'contacts.pin'),
                onPress: () => void togglePinned(name, !current.pinned),
              },
            ]
          : []),
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: () => void deleteConversation(name),
        },
      ]
    )
  }

  useEffect(() => {
    onDetailChange?.(chatOpen)
  }, [chatOpen, onDetailChange])

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return
    const onRouteChange = () => {
      const nextChannel = getInitialChatRoute()
      setChatOpen(Boolean(nextChannel))
      onDetailChange?.(Boolean(nextChannel))
      if (channel !== nextChannel) {
        loadRequestRef.current += 1
        selectedChannelRef.current = ''
        setMessages([])
        setChannel('')
      }
    }
    window.addEventListener('popstate', onRouteChange)
    window.addEventListener('most-route-change', onRouteChange)
    return () => {
      window.removeEventListener('popstate', onRouteChange)
      window.removeEventListener('most-route-change', onRouteChange)
    }
  }, [channel, onDetailChange])

  useEffect(() => {
    if (snapshot.node.status !== 'ready') return
    if (!api && !localMode) return
    let active = true
    const request = localMode
      ? bridge.listChannels?.() || Promise.resolve([])
      : api?.listChannels() || Promise.resolve([])
    void request
      .then(items => {
        if (!active) return
        const names = getJoinedChannels(items)
        setChannels(names)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [
    api,
    bridge,
    localMode,
    setChannels,
    snapshot.channelsVersion,
    snapshot.node.status,
  ])

  useEffect(() => {
    if (!localMode || !channel) return
    // A passive effect queued for the previous render can flush after
    // loadChannel() already switched channels; never merge another channel's
    // cached snapshot messages into the newly selected conversation.
    if (selectedChannelRef.current !== channel) return
    const items = snapshot.channelMessages?.[channel]
    if (items) setMessages(current => mergeChatMessages(current, items))
  }, [channel, localMode, snapshot.channelMessages])

  const loadChannel = useCallback(
    async (name: string) => {
      const normalizedName = normalizeChatChannel(name)
      if ((!api && !localMode) || !normalizedName || !conversation.ready)
        return false
      const request = ++loadRequestRef.current
      const isCurrent = () =>
        request === loadRequestRef.current &&
        scopeRef.current === conversationScope
      selectedChannelRef.current = normalizedName
      historyCursorRef.current = null
      historyRequestRef.current = false
      setLoadingHistory(false)
      setHasOlderMessages(false)
      setNearLatest(true)
      setChannel(normalizedName)
      setMessages([])
      setChatOpen(true)
      setActionSheetOpen(false)
      setEmojiOpen(false)
      setComposerMode('keyboard')
      Keyboard.dismiss()
      setLoading(true)
      try {
        const localMessages = localMode
          ? await bridge.getChannelMessages?.(normalizedName, { limit: 100 })
          : null
        const page = localMode
          ? null
          : await api?.getHistory(normalizedName, { limit: 100 })
        if (!isCurrent()) return false
        const savedHidden = await loadHiddenConversations(conversationScope)
        const nextHidden = savedHidden.filter(name => name !== normalizedName)
        if (savedHidden.includes(normalizedName)) {
          await saveHiddenConversations(conversationScope, nextHidden)
        }
        if (!isCurrent()) return false
        setHiddenState({ scope: conversationScope, channels: nextHidden })
        setChannel(normalizedName)
        const items = localMode ? localMessages || [] : page?.messages || []
        historyCursorRef.current = page?.nextCursor || null
        setHasOlderMessages(
          localMode ? items.length === 100 : Boolean(page?.nextCursor)
        )
        setMessages(current => mergeChatMessages(items, current))
        rememberMessages(normalizedName, items)
        setChannels(current =>
          current.some(item => item.name === normalizedName)
            ? current
            : [
                ...current,
                // Placeholder until the channel list refresh fills it in.
                {
                  name: normalizedName,
                  handle: '',
                  remark: '',
                  pinned: false,
                  public: false,
                },
              ]
        )
        return true
      } catch (error) {
        if (!isCurrent()) return false
        toast(
          getChatErrorMessage(
            error,
            t('chat.loadFailed'),
            t('chat.requestTimedOut')
          ),
          'error'
        )
        return false
      } finally {
        if (isCurrent()) setLoading(false)
      }
    },
    [
      api,
      bridge,
      endpoint,
      identity,
      invite,
      localMode,
      t,
      toast,
      conversationScope,
      conversation.ready,
      rememberMessages,
      setChannels,
    ]
  )

  const joinChannel = async () => {
    if (!api && !localMode) return
    const name = parseChatChannelInput(channelInput)
    if (!name) return
    setLoading(true)
    const scope = conversationScope
    try {
      const joined = localMode
        ? await bridge.createChannel?.({ name, type: 'public' })
        : await api?.createOrJoinChannel({ name })
      if (scopeRef.current !== scope) return
      const channelId = String(joined?.channelKey || '')
      if (!isChannelId(channelId)) throw new Error(t('chat.joinFailed'))
      if (identity) {
        try {
          const members = localMode
            ? await bridge.getChannelMemberProfiles?.(channelId)
            : await api?.getChannelMemberProfiles(channelId)
          if (scopeRef.current !== scope) return
          const author = identity.address.toLowerCase()
          if (
            members &&
            !members.some(
              member => member.address === author && member.profileUpdatedAt
            )
          ) {
            const signed = signChatBody(
              {
                kind: 'profile',
                channelId,
                author,
                createdAt: Date.now(),
                id: createClientMessageId(),
                displayName: identity.username.trim().slice(0, 50),
              },
              identity
            )
            if (localMode)
              await bridge.updateChannelMemberProfile?.({
                channelName: channelId,
                signed,
              })
            else await api?.updateChannelMemberProfile(channelId, signed)
          }
        } catch {
          if (scopeRef.current === scope)
            toast(t('chat.initialProfileFailed'), 'error')
        }
      }
      if (scopeRef.current !== scope) return
      setChannels(current => addJoinedChannel(current, { ...joined }))
      setChannelInput('')
      setJoinSheetOpen(false)
      if (await loadChannel(channelId)) updateChatRoute(channelId)
    } catch (error) {
      if (scopeRef.current !== scope) return
      toast(
        getChatErrorMessage(
          error,
          t('chat.joinFailed'),
          t('chat.requestTimedOut')
        ),
        'error'
      )
      setLoading(false)
    }
  }

  const openChannel = async (name: string) => {
    if (await loadChannel(name)) updateChatRoute(normalizeChatChannel(name))
  }

  useEffect(() => {
    const requestToken = openChannelRequest?.token
    const requestedChannel = normalizeChatChannel(
      openChannelRequest?.channel || ''
    )
    if (
      !requestedChannel ||
      requestToken === undefined ||
      !conversation.ready ||
      lastOpenChannelTokenRef.current === requestToken
    )
      return
    lastOpenChannelTokenRef.current = requestToken
    void loadChannel(requestedChannel).then(opened => {
      if (opened) updateChatRoute(requestedChannel)
    })
  }, [loadChannel, openChannelRequest?.token, conversation.ready])

  useEffect(() => {
    const routeChannel = getInitialChatRoute()
    if (!chatOpen || channel || !routeChannel || !channels.length) return
    void loadChannel(routeChannel)
  }, [chatOpen, channel, channels.length, loadChannel])

  const resolveChannelId = useCallback(
    async (name: string) => {
      if (isChannelId(name)) return name
      const cached = channelIdsRef.current.get(name)
      if (cached) return cached
      const items = (await (localMode
        ? bridge.listChannels?.()
        : api?.listChannels())) as Array<Record<string, unknown>> | undefined
      const wanted = normalizeChatChannel(name)
      const item = (items || []).find(
        value =>
          normalizeChatChannel(String(value.name || value.channelId || '')) ===
          wanted
      )
      const channelKey = String(item?.channelKey || '')
      if (!isChannelId(channelKey)) throw new Error(t('chat.sendFailed'))
      channelIdsRef.current.set(name, channelKey)
      return channelKey
    },
    [localMode, bridge, api, t]
  )

  const currentChannel = channels.find(item => item.name === channel)
  const channelTitle = currentChannel
    ? channelDisplayName(currentChannel)
    : `#${channel}`

  const call = useVoiceCall({
    channel,
    identity,
    localMode,
    endpoint,
    invite,
    client,
    resolveChannelId,
  })

  const closeChannel = () => {
    loadRequestRef.current += 1
    selectedChannelRef.current = ''
    conversation.flush()
    Keyboard.dismiss()
    setLoading(false)
    call.leave()
    setCallSheetOpen(false)
    setActionSheetOpen(false)
    setEmojiOpen(false)
    setShareRequest(null)
    setMessageMenu(null)
    setForwarding(null)
    setShownPerson(null)
    setComposerMode('keyboard')
    setChatOpen(false)
    onDetailChange?.(false)
    updateChatRoute()
  }

  // Closing the channel ends its call, so ask before doing that.
  const leaveChannel = () => {
    if (!call.joined) {
      closeChannel()
      return
    }
    alert(t('chat.voiceRoom'), t('chat.voiceLeaveConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('chat.voiceLeave'),
        style: 'destructive',
        onPress: closeChannel,
      },
    ])
  }

  useEffect(() => {
    if (!active || !joinRequest || lastJoinRequestRef.current === joinRequest)
      return
    lastJoinRequestRef.current = joinRequest
    closeChannel()
    setJoinSheetOpen(true)
  }, [active, joinRequest, closeChannel])

  const loadOlderMessages = async () => {
    if (loading || historyRequestRef.current || !hasOlderMessages || !channel)
      return
    const request = loadRequestRef.current
    const scope = conversationScope
    const target = channel
    historyRequestRef.current = true
    setLoadingHistory(true)
    try {
      const page = localMode
        ? null
        : await api?.getHistory(target, {
            limit: 100,
            before: historyCursorRef.current || undefined,
          })
      const items = localMode
        ? (await bridge.getChannelMessages?.(target, {
            limit: 100,
            offset: messages.length,
          })) || []
        : page?.messages || []
      if (request !== loadRequestRef.current || scopeRef.current !== scope)
        return
      historyCursorRef.current = page?.nextCursor || null
      setHasOlderMessages(
        localMode ? items.length === 100 : Boolean(page?.nextCursor)
      )
      setMessages(current => mergeChatMessages(items, current))
      rememberMessages(target, items)
    } catch {
      if (request === loadRequestRef.current && scopeRef.current === scope)
        toast(t('chat.historyFailed'), 'error')
    } finally {
      if (request === loadRequestRef.current && scopeRef.current === scope) {
        historyRequestRef.current = false
        setLoadingHistory(false)
      }
    }
  }

  const jumpToLatest = () => {
    setNearLatest(true)
    messageListRef.current?.scrollToOffset({ offset: 0, animated: false })
  }

  const setPersonBlocked = (person: Person, blocked: boolean) =>
    conversation.update(state =>
      blocked
        ? blockAuthor(state, person.address, person.label)
        : unblockAuthor(state, person.address)
    )

  const getPersonProps = (channelName: string) => (person: Person) => {
    const key = getBlockedAuthorKey(person.address)
    const item = channels.find(value => value.name === channelName)
    return {
      person,
      isSelf: key === getBlockedAuthorKey(ownAddress),
      blocked: isBlockedAuthor(blockedAuthors, person.address),
      channel: item?.handle || channelName,
      messages: mergeChatMessages(
        loadedChannelMessages[channelName] || [],
        channel === channelName ? messages : []
      ).filter(
        message =>
          message.type !== 'system' &&
          getBlockedAuthorKey(message.author) === key
      ),
      onBlockedChange: (blocked: boolean) => setPersonBlocked(person, blocked),
    }
  }

  const openPerson = (message: ChatMessage) => {
    Keyboard.dismiss()
    setShownPerson({
      address: message.author,
      label:
        message.authorName?.trim().replace(/#[a-f0-9]{4}$/i, '') ||
        `${message.author.slice(0, 6)}...${message.author.slice(-4)}`,
      avatar: message.avatar,
    })
  }

  const showMessageMenu = (message: ChatMessage) => {
    const bubble = bubbleRefs.current.get(getChatMessageKey(message))
    const list = messagesCardRef.current
    if (!bubble || !list) return
    // Relative to the list, which the menu fills: the same on every platform,
    // whatever the window's own offset is.
    list.measureInWindow((listX, listY) =>
      bubble.measureInWindow((x, y, width, height) =>
        setMessageMenu({
          message,
          bubble: { x: x - listX, y: y - listY, width, height },
        })
      )
    )
  }

  const copyMessage = (message: ChatMessage) => {
    const attachment = getMessageAttachment(message)
    void Clipboard.setStringAsync(
      attachment ? toShareableAttachment(attachment).link : message.content
    )
      .then(() => toast(t('chat.copied'), 'success'))
      .catch(() => toast(t('app.clipboard.failed'), 'error'))
  }

  const forwardedAttachment = forwarding && getMessageAttachment(forwarding)
  const forwardMessage = async (
    message: ChatMessage,
    targetChannel: string,
    attempt: ForwardAttempt
  ) => {
    if (requireSignIn() || blockWhenOffline()) return false
    const scope = conversationScope
    const original = getMessageAttachment(message)
    const attachment = original ? toShareableAttachment(original) : undefined
    try {
      const sent = await sendSigned(targetChannel, attempt, {
        content: attachment?.link || message.content,
        attachment,
      })
      if (!sent) throw new Error(t('chat.sendFailed'))
      if (scopeRef.current !== scope) return true
      rememberMessages(targetChannel, [sent])
      if (selectedChannelRef.current === targetChannel) {
        setNearLatest(true)
        setMessages(current => mergeChatMessages(current, [sent]))
      }
      toast(t('chat.forwarded'), 'success')
      return true
    } catch (error) {
      if (scopeRef.current === scope)
        toast(
          getChatErrorMessage(
            error,
            t('chat.sendFailed'),
            t('chat.requestTimedOut')
          ),
          'error'
        )
      return false
    }
  }

  useEffect(() => {
    if (Platform.OS !== 'android' || !active || !chatOpen) return
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        if (messageMenu) setMessageMenu(null)
        else if (emojiOpen) setEmojiOpen(false)
        else leaveChannel()
        return true
      }
    )
    return () => subscription.remove()
  }, [
    active,
    chatOpen,
    emojiOpen,
    messageMenu,
    conversation.flush,
    call.joined,
  ])

  const blockWhenOffline = () => {
    if (snapshot.node.status === 'ready') return false
    toast(t('chat.sendOffline'), 'error')
    return true
  }

  const send = async () => {
    const content = draft.trim()
    if (
      (!api && !localMode) ||
      !channel ||
      !content ||
      sending ||
      loading ||
      requireSignIn()
    )
      return
    if (blockWhenOffline()) return
    setSending(true)
    const targetChannel = channel
    const scope = conversationScope
    const previousAttempt = textAttemptsRef.current.get(targetChannel)
    const attempt =
      previousAttempt?.content === content
        ? previousAttempt
        : { content, clientMessageId: createClientMessageId() }
    textAttemptsRef.current.set(targetChannel, attempt)
    try {
      const message = await sendSigned(targetChannel, attempt, {
        content,
        mentions: getDraftMentions(content, mentionTargets),
      })
      if (!message) throw new Error(t('chat.sendFailed'))
      if (scopeRef.current !== scope) return
      if (textAttemptsRef.current.get(targetChannel) === attempt)
        textAttemptsRef.current.delete(targetChannel)
      rememberMessages(targetChannel, [message])
      if (selectedChannelRef.current === targetChannel) setNearLatest(true)
      if (selectedChannelRef.current === targetChannel)
        setMessages(current => mergeChatMessages(current, [message]))
      conversation.update(state =>
        clearSentDraft(state, targetChannel, content)
      )
    } catch (error) {
      if (scopeRef.current !== scope) return
      toast(
        getChatErrorMessage(
          error,
          t('chat.sendFailed'),
          t('chat.requestTimedOut')
        ),
        'error'
      )
    } finally {
      if (scopeRef.current === scope) setSending(false)
    }
  }

  const runAfterSheetClose = (action: () => void) => {
    if (Platform.OS === 'ios') pendingSheetActionRef.current = action
    setActionSheetOpen(false)
    if (Platform.OS !== 'ios') action()
  }

  const sendAttachment = async (
    source: 'file' | 'photos' | 'camera' = 'file'
  ) => {
    if (
      (!api && !localMode) ||
      !channel ||
      sending ||
      loading ||
      requireSignIn()
    )
      return
    if (blockWhenOffline()) return
    const targetChannel = channel
    const scope = conversationScope
    setSending(true)
    try {
      const attachment = await onPublishAttachment(source)
      if (!attachment) return
      if (scopeRef.current !== scope) return
      const message = await sendSigned(
        targetChannel,
        { clientMessageId: createClientMessageId() },
        { content: attachment.link, attachment }
      )
      if (!message) throw new Error(t('chat.attachmentFailed'))
      if (scopeRef.current !== scope) return
      rememberMessages(targetChannel, [message])
      if (selectedChannelRef.current === targetChannel) setNearLatest(true)
      if (selectedChannelRef.current === targetChannel)
        setMessages(current => mergeChatMessages(current, [message]))
    } catch (error) {
      if (scopeRef.current !== scope) return
      toast(
        getChatErrorMessage(
          error,
          t('chat.attachmentFailed'),
          t('chat.requestTimedOut')
        ),
        'error'
      )
    } finally {
      if (scopeRef.current === scope) setSending(false)
    }
  }

  const toggleComposerMode = () => {
    setEmojiOpen(false)
    if (composerMode === 'keyboard') Keyboard.dismiss()
    setComposerMode(current => (current === 'keyboard' ? 'voice' : 'keyboard'))
  }

  useLayoutEffect(() => {
    if (Platform.OS !== 'web' || composerMode !== 'keyboard') return
    const input = draftInputRef.current as unknown as HTMLTextAreaElement | null
    if (!input) return
    // Measure from the natural height so deleting text can shrink the textarea.
    input.style.height = 'auto'
    const height = Math.max(42, Math.min(240, input.scrollHeight + 2))
    input.style.height = `${height}px`
    setDraftHeight(height)
  }, [draft, draftWidth, composerMode, channel])

  const mentionTargets = useMemo(
    () =>
      getMentionTargets(
        memberProfiles.channel === channel ? memberProfiles.items : [],
        visibleMessages,
        ownAddress,
        conversation.state.blocked
      ),
    [
      memberProfiles,
      channel,
      visibleMessages,
      ownAddress,
      conversation.state.blocked,
    ]
  )
  const mentionSuggestions =
    composerMode === 'keyboard' && !emojiOpen
      ? getMentionSuggestions(draft, draftCaret, mentionTargets)
      : []
  const isTypingMention = Boolean(getMentionTrigger(draft, draftCaret))

  // Names come from the channel's profiles: read when a mention starts, and
  // kept current, with who is online, while the member list is shown.
  const sharingName = active ? sharingChannel?.name || '' : ''
  const membersOf = sharingName || (isTypingMention ? channel : '')
  useEffect(() => {
    if (!membersOf) return
    let current = true
    const load = async () => {
      try {
        const channelId = await resolveChannelId(membersOf)
        const [items, presence] = await Promise.all([
          localMode
            ? bridge.getChannelMemberProfiles?.(channelId)
            : api?.getChannelMemberProfiles(channelId),
          // The built-in node keeps presence in the snapshot.
          localMode || !sharingName ? [] : api?.getChannelPresence(channelId),
        ])
        if (current)
          setMemberProfiles({
            channel: membersOf,
            items: items || [],
            presence: presence || [],
            failed: false,
          })
      } catch {
        // Authors of the loaded messages are still listed.
        if (current)
          setMemberProfiles(previous =>
            previous.channel === membersOf
              ? { ...previous, failed: true }
              : { channel: membersOf, items: [], presence: [], failed: true }
          )
      }
    }
    void load()
    const timer = sharingName
      ? setInterval(() => void load(), MEMBER_REFRESH_MS)
      : undefined
    return () => {
      current = false
      clearInterval(timer)
    }
  }, [membersOf, sharingName, localMode, api, bridge, resolveChannelId])

  const sharingMembers = sharingChannel
    ? withDistinctLabels(
        getChannelMembers(
          memberProfiles.channel === sharingChannel.name
            ? memberProfiles.items
            : [],
          mergeChatMessages(
            channelMessages[sharingChannel.name] || [],
            channel === sharingChannel.name ? visibleMessages : []
          ),
          localMode
            ? snapshot.channelPresence?.[sharingChannel.name]
            : memberProfiles.channel === sharingChannel.name
              ? memberProfiles.presence
              : []
        )
      )
    : []

  const pickMention = (target: MentionTarget) => {
    const picked = insertMention(draft, draftCaret, target)
    setDraft(picked.content)
    setDraftCaret(picked.caret)
    pendingCaretRef.current = picked.caret
  }

  // The caret can only move once the input holds the new text.
  useEffect(() => {
    const caret = pendingCaretRef.current
    if (caret === null) return
    pendingCaretRef.current = null
    const input = draftInputRef.current
    if (Platform.OS === 'web')
      (input as unknown as HTMLTextAreaElement | null)?.setSelectionRange(
        caret,
        caret
      )
    else input?.setSelection(caret, caret)
  }, [draft])

  const appendEmoji = (emoji: string) => {
    setDraft(`${draft}${emoji}`)
  }

  // Every message is signed with this device's key (signatures.md §4); the
  // signature binds it to the channel's public ID.
  const requireSignIn = () => {
    if (identity) return false
    alert(t('chat.signInRequired'), t('chat.signInRequiredBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('node.account.signIn'), onPress: onSignIn },
    ])
    return true
  }

  useEffect(() => {
    if (
      !identity ||
      !active ||
      !foreground ||
      !chatOpen ||
      !channel ||
      snapshot.node.status !== 'ready'
    )
      return
    if (!localMode && !connectedSocket?.connected) return
    let cancelled = false
    let timer: ReturnType<typeof setInterval> | undefined
    let leave: (() => void) | undefined
    void resolveChannelId(channel)
      .then(channelId => {
        if (cancelled) return
        const sessionId = createClientMessageId()
        const send = (action: 'join' | 'heartbeat' | 'leave') => {
          const body = {
            kind: 'presence',
            channelId,
            author: identity.address.toLowerCase(),
            id: createClientMessageId(),
            createdAt: Date.now(),
            sessionId,
            status:
              action === 'join'
                ? 'online'
                : action === 'leave'
                  ? 'offline'
                  : 'heartbeat',
            displayName: identity.username,
          }
          const input = {
            action,
            channelName: channelId,
            signed: signChatBody(body, identity),
          }
          if (localMode)
            void bridge.sendChannelPresence?.(input).catch(() => {})
          else connectedSocket?.sendPresence(input)
        }
        send('join')
        leave = () => {
          send('leave')
          if (leaveSocketPresenceRef.current === leave)
            leaveSocketPresenceRef.current = undefined
          leave = undefined
        }
        if (!localMode) leaveSocketPresenceRef.current = leave
        timer = setInterval(() => send('heartbeat'), 15000)
      })
      .catch(() => {})
    return () => {
      cancelled = true
      clearInterval(timer)
      leave?.()
    }
  }, [
    identity,
    active,
    foreground,
    chatOpen,
    channel,
    snapshot.node.status,
    localMode,
    connectedSocket,
    resolveChannelId,
    bridge,
  ])

  // A retry resends the attempt's envelope unchanged, so the node treats it
  // as the same message.
  const sendSigned = async (
    targetChannel: string,
    attempt: { clientMessageId: string; signed?: SignedEnvelope },
    fields: {
      content: string
      attachment?: ChatAttachment
      mentions?: ChatMention[]
    }
  ) => {
    if (!identity) throw new Error(t('chat.signInRequired'))
    if (!attempt.signed) {
      const body = buildMessageBody({
        channelId: await resolveChannelId(targetChannel),
        author: identity.address,
        id: attempt.clientMessageId,
        content: fields.content,
        authorName: identity.username,
        attachment: fields.attachment,
        mentions: fields.mentions,
      })
      attempt.signed = signChatBody(body, identity)
    }
    return localMode
      ? bridge.sendChannelMessage?.({
          channelName: targetChannel,
          signed: attempt.signed,
        })
      : api?.sendMessage(targetChannel, attempt.signed)
  }

  const sendVoiceMessage = async (recording: VoiceRecording) => {
    if (!channel || sending || loading || (!localMode && !api))
      throw new Error(t('chat.sendFailed'))
    if (!identity) throw new Error(t('chat.signInRequired'))
    const targetChannel = channel
    const scope = conversationScope
    const previousAttempt = voiceAttemptRef.current
    const attempt: NonNullable<typeof voiceAttemptRef.current> =
      previousAttempt?.scope === scope &&
      previousAttempt.channel === targetChannel &&
      previousAttempt.uri === recording.uri
        ? previousAttempt
        : {
            scope,
            channel: targetChannel,
            uri: recording.uri,
            clientMessageId: createClientMessageId(),
          }
    voiceAttemptRef.current = attempt
    setSending(true)
    setPlayingMessageKey('')
    try {
      const attachment =
        attempt.attachment || (await onPublishVoiceMessage(recording))
      attempt.attachment = attachment
      if (
        scopeRef.current !== scope ||
        selectedChannelRef.current !== targetChannel
      )
        throw new Error(t('chat.sendFailed'))
      const message = await sendSigned(targetChannel, attempt, {
        content: attachment.link,
        attachment,
      })
      if (!message) throw new Error(t('chat.sendFailed'))
      if (voiceAttemptRef.current === attempt) voiceAttemptRef.current = null
      if (scopeRef.current !== scope) return
      rememberMessages(targetChannel, [message])
      if (selectedChannelRef.current === targetChannel) {
        setNearLatest(true)
        setMessages(current => mergeChatMessages(current, [message]))
      }
    } finally {
      if (scopeRef.current === scope) setSending(false)
    }
  }

  if (!localMode && !endpoint)
    return (
      <View style={styles.empty}>
        <MessageCircle size={32} color={theme.colors.textMuted} />
        <Text style={styles.emptyTitle}>{t('chat.remoteRequired')}</Text>
        <Text style={styles.emptyBody}>{t('chat.remoteRequiredBody')}</Text>
      </View>
    )
  if (!localMode && !identity)
    return (
      <View style={styles.empty}>
        <MessageCircle size={32} color={theme.colors.textMuted} />
        <Text style={styles.emptyTitle}>{t('chat.signInRequired')}</Text>
        <Text style={styles.emptyBody}>{t('chat.signInRequiredBody')}</Text>
      </View>
    )

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      enabled={!joinSheetOpen}
      // KAV 按相对父级的 frame.y 计算遮挡，需补上外层 SafeAreaView 的顶部安全区。
      keyboardVerticalOffset={insets.top}
      style={[styles.container, chatOpen ? styles.detailContainer : null]}
    >
      {!chatOpen ? (
        <>
          <View style={styles.listHeader}>
            <Text accessibilityRole="header" style={styles.listTitle}>
              {PRODUCT_PROFILE.displayName}
            </Text>
            <IconButton
              accessibilityLabel={t('chat.joinChannel')}
              onPress={() => setJoinSheetOpen(true)}
            >
              <Plus size={24} color={theme.colors.text} />
            </IconButton>
          </View>
          <View style={styles.searchRow}>
            <Search size={18} color={theme.colors.textMuted} />
            <MostTextInput
              accessibilityLabel={t('chat.search')}
              autoCapitalize="none"
              value={search}
              onChangeText={setSearch}
              placeholder={t('chat.searchPlaceholder')}
              style={styles.searchInput}
            />
            {search ? (
              <IconButton
                accessibilityLabel={t('chat.clearSearch')}
                onPress={() => setSearch('')}
                variant="ghost"
              >
                <X size={18} color={theme.colors.textMuted} />
              </IconButton>
            ) : null}
          </View>
          {connectionNotice}
          <View style={styles.channelListCard}>
            <FlatList
              data={visibleChannels}
              keyExtractor={item => item.name}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.channelList}
              ListEmptyComponent={
                <View style={styles.emptyInline}>
                  <Text style={styles.emptyBody}>
                    {t(
                      search.trim()
                        ? 'chat.noSearchResults'
                        : 'chat.chooseChannel'
                    )}
                  </Text>
                  {search.trim() ? null : (
                    <MostButton onPress={onReceiveFile}>
                      {t('chat.receiveFile')}
                    </MostButton>
                  )}
                </View>
              }
              renderItem={({ item }) => (
                <View
                  style={[
                    styles.channelListRow,
                    item.pinned ? styles.pinnedRow : null,
                  ]}
                >
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${channelDisplayName(item)}${item.unread ? `, ${t('chat.unreadCount', { count: item.unread > 99 ? '99+' : item.unread })}` : ''}`}
                    disabled={!conversation.ready}
                    onPress={() => void openChannel(item.name)}
                    onLongPress={() => showConversationMenu(item.name)}
                    style={({ pressed }) => [
                      styles.channelRow,
                      pressed ? styles.pressed : null,
                    ]}
                  >
                    <View style={styles.channelAvatar}>
                      <MessageCircle size={18} color={theme.colors.accent} />
                      {item.unread ? (
                        <View style={styles.unreadBadge}>
                          <Text style={styles.unreadBadgeText}>
                            {item.unread > 99 ? '99+' : item.unread}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <View style={styles.channelRowText}>
                      <Text numberOfLines={1} style={styles.channelText}>
                        {channelDisplayName(item)}
                      </Text>
                      <Text numberOfLines={1} style={styles.channelPreview}>
                        {item.mentioned ? (
                          <Text style={styles.draftLabel}>
                            {t('chat.mentionedLabel')}
                          </Text>
                        ) : null}
                        {item.draft.trim() ? (
                          <>
                            <Text style={styles.draftLabel}>
                              {t('chat.draftLabel')}
                            </Text>
                            {item.draft.replace(/\s+/g, ' ')}
                          </>
                        ) : item.lastMessage ? (
                          `${item.lastMessage.authorName ? `${item.lastMessage.authorName}: ` : ''}${getMessageAttachment(item.lastMessage)?.fileName ? t('chat.attachmentLabel', { fileName: getMessageAttachment(item.lastMessage)?.fileName || '' }) : item.lastMessage.content.replace(/\s+/g, ' ')}`
                        ) : (
                          t('chat.openHint')
                        )}
                      </Text>
                    </View>
                    {(peerMap[normalizeChatChannel(item.name)] || 0) > 0 ? (
                      <View
                        accessibilityLabel={t(
                          peerMap[normalizeChatChannel(item.name)] === 1
                            ? 'status.channelConnected.title.one'
                            : 'status.channelConnected.title',
                          { count: peerMap[normalizeChatChannel(item.name)] }
                        )}
                        style={styles.presenceDot}
                      />
                    ) : null}
                    {item.lastMessageAt ? (
                      <Text style={styles.channelTime}>
                        {new Intl.DateTimeFormat(locale, {
                          ...(new Date(item.lastMessageAt).toDateString() ===
                          new Date().toDateString()
                            ? { hour: '2-digit', minute: '2-digit' }
                            : { month: 'numeric', day: 'numeric' }),
                        }).format(item.lastMessageAt)}
                      </Text>
                    ) : null}
                  </Pressable>
                  <IconButton
                    accessibilityLabel={t('chat.conversationOptions', {
                      channel: item.remark || channelLabel(item),
                    })}
                    onPress={() => showConversationMenu(item.name)}
                    variant="ghost"
                  >
                    <MoreHorizontal
                      size={20}
                      color={theme.colors.textSecondary}
                    />
                  </IconButton>
                </View>
              )}
            />
          </View>
        </>
      ) : (
        <>
          <View style={styles.detailHeader}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('chat.back')}
              onPress={leaveChannel}
              style={styles.backButton}
            >
              <ArrowLeft size={20} color={theme.colors.text} />
            </Pressable>
            <Text numberOfLines={1} style={styles.detailTitle}>
              {channelTitle}
            </Text>
            {channel ? (
              <View style={styles.detailActions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('chat.channelInfo')}
                  onPress={() => {
                    Keyboard.dismiss()
                    setShareRequest({ scope: conversationScope, name: channel })
                  }}
                  style={styles.detailActionButton}
                >
                  <MoreHorizontal size={20} color={theme.colors.text} />
                </Pressable>
              </View>
            ) : (
              <View style={styles.detailHeaderSpacer} />
            )}
          </View>
          {detailNotice}
          {!identity ? (
            <MostButton onPress={onSignIn} variant="ghost">
              {t('chat.signInRequired')}
            </MostButton>
          ) : null}
          {call.joined || call.participants.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => setCallSheetOpen(true)}
              style={styles.voiceBanner}
            >
              <PhoneCall size={16} color={theme.colors.accent} />
              <Text style={styles.voiceBannerText}>
                {call.joined
                  ? t('chat.voiceReturn')
                  : t('chat.voiceActive', { count: call.participants.length })}
              </Text>
            </Pressable>
          ) : null}
          <View
            ref={messagesCardRef}
            collapsable={false}
            style={[
              styles.messagesCard,
              chatOpen ? styles.detailMessagesCard : null,
            ]}
          >
            {loading ? (
              <ActivityIndicator
                color={theme.colors.accent}
                style={styles.loader}
              />
            ) : null}
            {!loading && !channel ? (
              <View style={styles.emptyInline}>
                <Text style={styles.emptyBody}>{t('chat.chooseChannel')}</Text>
              </View>
            ) : null}
            <FlatList
              ref={messageListRef}
              inverted
              data={visibleMessages}
              keyExtractor={getChatMessageKey}
              keyboardShouldPersistTaps="handled"
              maintainVisibleContentPosition={{
                minIndexForVisible: 0,
                autoscrollToTopThreshold: 80,
              }}
              onScroll={event =>
                setNearLatest(event.nativeEvent.contentOffset.y < 80)
              }
              scrollEventThrottle={100}
              onContentSizeChange={() => {
                if (nearLatest)
                  messageListRef.current?.scrollToOffset({
                    offset: 0,
                    animated: false,
                  })
              }}
              ListFooterComponent={
                hasOlderMessages ? (
                  <MostButton
                    disabled={loadingHistory}
                    onPress={() => void loadOlderMessages()}
                    variant="ghost"
                  >
                    {loadingHistory
                      ? t('chat.loadingHistory')
                      : t('chat.loadOlderMessages')}
                  </MostButton>
                ) : null
              }
              contentContainerStyle={styles.messages}
              renderItem={({ item, index }) => {
                const mine = isOwnChatMessage(
                  item,
                  identity?.address || snapshot.node.userAddress || ''
                )
                const attachment = getMessageAttachment(item)
                const state = attachment
                  ? getAttachmentState(
                      attachment.cid,
                      snapshot.holdings,
                      snapshot.transfers
                    )
                  : null
                const action =
                  state?.status === 'available'
                    ? 'chat.openAttachment'
                    : state?.status === 'running'
                      ? 'chat.receivingAttachment'
                      : state?.status === 'failed'
                        ? 'chat.retryAttachment'
                        : 'chat.receiveAttachment'
                const actionLabel = t(action, {
                  progress: Math.round(state?.transfer?.progress || 0),
                })
                const imageReady =
                  attachment?.kind === 'image' && state?.holding
                const fileCard =
                  attachment &&
                  !imageReady &&
                  !(attachment.kind === 'audio' && state?.holding)
                return (
                  <View>
                    {shouldShowMessageTime(item, visibleMessages[index + 1]) ? (
                      <Text style={styles.timestamp}>
                        {formatMessageTime(item.timestamp!)}
                      </Text>
                    ) : null}
                    <View
                      style={[
                        styles.messageRow,
                        mine ? styles.messageRowMine : null,
                      ]}
                    >
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('chat.openPerson', {
                          name: item.authorName || item.author,
                        })}
                        onPress={() => openPerson(item)}
                      >
                        <ChatAvatar
                          address={item.author}
                          avatar={item.avatar}
                        />
                      </Pressable>
                      <View
                        style={[
                          styles.messageBody,
                          mine ? styles.messageBodyMine : null,
                        ]}
                      >
                        {!mine ? (
                          <Text numberOfLines={1} style={styles.author}>
                            {item.authorName}
                          </Text>
                        ) : null}
                        <Pressable
                          ref={node => {
                            const key = getChatMessageKey(item)
                            if (node) bubbleRefs.current.set(key, node)
                            else bubbleRefs.current.delete(key)
                          }}
                          accessible={!attachment}
                          accessibilityRole={attachment ? undefined : 'button'}
                          accessibilityLabel={
                            attachment
                              ? undefined
                              : t('chat.messageActionsA11y', {
                                  author: item.authorName,
                                  content: item.content,
                                })
                          }
                          onLongPress={() => showMessageMenu(item)}
                          style={[
                            styles.message,
                            mine ? styles.messageMine : null,
                            fileCard ? styles.fileMessage : null,
                            imageReady ? styles.imageMessage : null,
                          ]}
                        >
                          {!imageReady ? (
                            <View
                              style={[
                                styles.bubbleTail,
                                mine
                                  ? styles.bubbleTailMine
                                  : styles.bubbleTailOther,
                                fileCard
                                  ? mine
                                    ? styles.fileTailMine
                                    : styles.fileTailOther
                                  : null,
                              ]}
                            />
                          ) : null}
                          {imageReady && attachment && state.holding ? (
                            <ChatImagePreview
                              key={`${conversationScope}:${attachment.cid}`}
                              client={client}
                              cid={attachment.cid}
                              fileName={attachment.fileName}
                              mimeType={attachment.mimeType}
                              active={active && foreground}
                              onLongPress={() => showMessageMenu(item)}
                              onSave={() =>
                                void onSaveAttachment(state.holding!)
                              }
                              onOpen={() =>
                                void onOpenAttachment(state.holding!)
                              }
                            />
                          ) : attachment ? (
                            attachment.kind === 'audio' && state?.holding ? (
                              <VoiceAudioPlayer
                                mine={mine}
                                onLongPress={() => showMessageMenu(item)}
                                key={`${conversationScope}:${getChatMessageKey(item)}`}
                                active={
                                  active &&
                                  foreground &&
                                  !voiceRecordingActive &&
                                  !call.joined &&
                                  (!playingMessageKey ||
                                    playingMessageKey ===
                                      getChatMessageKey(item))
                                }
                                onPlay={() =>
                                  setPlayingMessageKey(getChatMessageKey(item))
                                }
                                loadUri={async () => {
                                  const result = await client.exportHolding({
                                    cid: attachment.cid,
                                    fileName: attachment.fileName,
                                    mimeType: attachment.mimeType,
                                  })
                                  return /^(?:file:|content:|blob:|https?:)/.test(
                                    result.filePath
                                  )
                                    ? result.filePath
                                    : `file://${result.filePath}`
                                }}
                              />
                            ) : (
                              <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={`${attachment.fileName}, ${actionLabel}`}
                                disabled={state?.status === 'running'}
                                onPress={() => {
                                  if (state?.holding)
                                    void onOpenAttachment(state.holding)
                                  else onReceiveAttachment(attachment)
                                }}
                                onLongPress={() => showMessageMenu(item)}
                                style={styles.attachmentButton}
                              >
                                <View style={styles.fileInfo}>
                                  <Text
                                    numberOfLines={2}
                                    style={styles.attachmentName}
                                  >
                                    {attachment.fileName}
                                  </Text>
                                  {typeof attachment.size === 'number' ? (
                                    <Text style={styles.attachmentDetails}>
                                      {formatAttachmentSize(attachment.size)}
                                    </Text>
                                  ) : null}
                                  {!state?.holding ? (
                                    <Text style={styles.attachmentAction}>
                                      {actionLabel}
                                    </Text>
                                  ) : null}
                                </View>
                                <View style={styles.fileIcon}>
                                  {state?.status === 'running' ? (
                                    <ActivityIndicator
                                      color={theme.colors.accent}
                                    />
                                  ) : attachment.kind === 'image' ? (
                                    <ImageIcon
                                      size={30}
                                      color={theme.colors.textSecondary}
                                    />
                                  ) : attachment.kind === 'audio' ? (
                                    <Volume2
                                      size={30}
                                      color={theme.colors.textSecondary}
                                    />
                                  ) : (
                                    <FileText
                                      size={30}
                                      color={theme.colors.textSecondary}
                                    />
                                  )}
                                </View>
                              </Pressable>
                            )
                          ) : (
                            <Text
                              style={[
                                styles.content,
                                mine ? styles.messageMineText : null,
                              ]}
                            >
                              {getMessageParts(item).map((part, partIndex) =>
                                part.address ? (
                                  <Text
                                    key={partIndex}
                                    style={
                                      mine
                                        ? styles.mentionMine
                                        : part.address ===
                                            ownAddress.toLowerCase()
                                          ? styles.mentionSelf
                                          : styles.mention
                                    }
                                  >
                                    {part.text}
                                  </Text>
                                ) : (
                                  part.text
                                )
                              )}
                            </Text>
                          )}
                        </Pressable>
                        {mine &&
                        item === latestOwnMessage &&
                        channelPeers !== null ? (
                          <Text style={styles.deliveryNote}>
                            {t(
                              channelPeers === 1
                                ? 'status.delivery.peers.one'
                                : channelPeers > 0
                                  ? 'status.delivery.peers'
                                  : 'status.delivery.localOnly',
                              { count: channelPeers }
                            )}
                          </Text>
                        ) : null}
                      </View>
                    </View>
                  </View>
                )
              }}
            />
            {messageMenu ? (
              <BubbleMenu
                bubble={messageMenu.bubble}
                items={[
                  {
                    key: 'copy',
                    label: t('common.copy'),
                    icon: color => <Copy size={20} color={color} />,
                    onPress: () => copyMessage(messageMenu.message),
                  },
                  {
                    key: 'forward',
                    label: t('chat.forward'),
                    icon: color => <Forward size={20} color={color} />,
                    onPress: () => setForwarding(messageMenu.message),
                  },
                ]}
                onClose={() => setMessageMenu(null)}
              />
            ) : null}
            {!nearLatest ? (
              <MostButton
                onPress={jumpToLatest}
                variant="ghost"
                style={styles.latestButton}
              >
                {t('chat.jumpToLatest')}
              </MostButton>
            ) : null}
            {mentionSuggestions.length ? (
              <ScrollView
                style={styles.mentionList}
                keyboardShouldPersistTaps="always"
              >
                {mentionSuggestions.map(target => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('chat.mentionMember', {
                      name: target.label,
                    })}
                    key={target.address}
                    onPress={() => pickMention(target)}
                    style={styles.mentionOption}
                  >
                    <ChatAvatar
                      address={target.address}
                      avatar={target.avatar}
                    />
                    <Text numberOfLines={1} style={styles.mentionName}>
                      {target.label}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}
            <View style={styles.composer}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  composerMode === 'keyboard'
                    ? t('chat.switchToVoice')
                    : t('chat.switchToKeyboard')
                }
                onPress={toggleComposerMode}
                style={styles.composerIconButton}
              >
                {composerMode === 'keyboard' ? (
                  <Mic size={22} color={theme.colors.text} />
                ) : (
                  <KeyboardIcon size={22} color={theme.colors.text} />
                )}
              </Pressable>
              {composerMode === 'keyboard' ? (
                <MostTextInput
                  ref={draftInputRef}
                  accessibilityLabel={t('chat.messagePlaceholder')}
                  onLayout={event =>
                    setDraftWidth(event.nativeEvent.layout.width)
                  }
                  onContentSizeChange={event => {
                    if (Platform.OS !== 'web')
                      setDraftHeight(
                        Math.max(
                          42,
                          Math.min(
                            240,
                            Math.ceil(event.nativeEvent.contentSize.height) + 2
                          )
                        )
                      )
                  }}
                  value={draft}
                  onChangeText={setDraft}
                  onSelectionChange={event =>
                    setDraftCaret(event.nativeEvent.selection.end)
                  }
                  onFocus={() => {
                    setEmojiOpen(false)
                    jumpToLatest()
                  }}
                  onKeyPress={event => {
                    // 桌面浏览器：Enter 发送，Shift+Enter 换行；输入法组字和触屏保持原行为。
                    if (Platform.OS !== 'web') return
                    const key = event.nativeEvent as unknown as {
                      key: string
                      shiftKey?: boolean
                      isComposing?: boolean
                    }
                    if (
                      key.key !== 'Enter' ||
                      key.shiftKey ||
                      key.isComposing ||
                      !window.matchMedia('(pointer: fine)').matches
                    )
                      return
                    event.preventDefault()
                    void send()
                  }}
                  placeholder={t('chat.messagePlaceholder')}
                  multiline
                  numberOfLines={1}
                  scrollEnabled={draftHeight >= 240}
                  editable={conversation.ready && !loading}
                  style={styles.draft}
                />
              ) : (
                <VoiceMessageRecorder
                  key={`${conversationScope}:${channel}`}
                  active={active && foreground}
                  disabled={sending || loading || !channel || call.joined}
                  onSend={sendVoiceMessage}
                  onActivityChange={setVoiceRecordingActive}
                />
              )}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t(
                  emojiOpen ? 'chat.switchToKeyboard' : 'chat.emoji'
                )}
                onPress={() => {
                  if (emojiOpen) {
                    setEmojiOpen(false)
                    draftInputRef.current?.focus()
                  } else {
                    Keyboard.dismiss()
                    setComposerMode('keyboard')
                    setEmojiOpen(true)
                  }
                }}
                style={styles.composerIconButton}
              >
                {emojiOpen ? (
                  <KeyboardIcon size={22} color={theme.colors.text} />
                ) : (
                  <Smile size={22} color={theme.colors.text} />
                )}
              </Pressable>
              {composerMode === 'keyboard' && draft.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('chat.send')}
                  disabled={
                    sending ||
                    loading ||
                    !draft.trim() ||
                    !channel ||
                    (!localMode && !identity)
                  }
                  onPress={() => void send()}
                  style={[
                    styles.sendButton,
                    sending || !draft.trim() || !channel
                      ? styles.disabled
                      : null,
                  ]}
                >
                  {sending ? (
                    <ActivityIndicator color={theme.colors.onAccent} />
                  ) : (
                    <Text style={styles.sendLabel}>{t('chat.sendShort')}</Text>
                  )}
                </Pressable>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('chat.moreActions')}
                  disabled={sending || !channel}
                  onPress={() => {
                    Keyboard.dismiss()
                    setEmojiOpen(false)
                    setActionSheetOpen(true)
                  }}
                  style={[
                    styles.composerIconButton,
                    sending || !channel ? styles.disabled : null,
                  ]}
                >
                  <Plus size={23} color={theme.colors.text} />
                </Pressable>
              )}
            </View>
            {emojiOpen ? (
              <ScrollView
                style={styles.emojiPanel}
                contentContainerStyle={styles.emojiGrid}
                keyboardShouldPersistTaps="always"
              >
                {CHAT_EMOJIS.map(emoji => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={emoji}
                    key={emoji}
                    onPress={() => appendEmoji(emoji)}
                    style={styles.emojiButton}
                  >
                    <Text style={styles.emoji}>{emoji}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}
          </View>
          <Modal
            animationType="slide"
            onRequestClose={() => setCallSheetOpen(false)}
            visible={callSheetOpen}
          >
            <SafeAreaView style={styles.voiceScreen}>
              <View style={styles.voiceHeader}>
                <Text style={styles.voiceTitle}>
                  {t('chat.voiceRoom')} · {channelTitle}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('chat.voiceMinimize')}
                  onPress={() => setCallSheetOpen(false)}
                  style={styles.backButton}
                >
                  <Minimize2 size={22} color={theme.colors.text} />
                </Pressable>
              </View>
              {call.error ? (
                <Text style={styles.voiceError}>{call.error}</Text>
              ) : null}
              <Text style={styles.voiceHint}>
                {call.interrupted
                  ? t('chat.voiceInterrupted')
                  : call.participants.some(item => item.connection === 'failed')
                    ? t('chat.voiceNoDirect')
                    : t('chat.voiceHint')}
              </Text>
              <FlatList
                data={call.participants}
                keyExtractor={participant => participant.sessionId}
                contentContainerStyle={styles.voiceMembers}
                ListEmptyComponent={
                  <Text style={styles.voiceHint}>{t('chat.voiceEmpty')}</Text>
                }
                renderItem={({ item }) => (
                  <View style={styles.voiceMember}>
                    <View style={styles.voiceAvatar}>
                      <UserRound size={28} color={theme.colors.accent} />
                    </View>
                    <View style={styles.voiceMemberText}>
                      <Text style={styles.voiceMemberName}>
                        {item.displayName || item.address}
                      </Text>
                      {call.joined ? (
                        <Text
                          style={
                            item.connection === 'failed'
                              ? styles.voiceError
                              : styles.voiceMemberStatus
                          }
                        >
                          {item.local
                            ? t('chat.voiceYou')
                            : t(
                                VOICE_CONNECTION_LABELS[
                                  item.connection || 'connecting'
                                ]
                              )}
                        </Text>
                      ) : null}
                    </View>
                    {item.micMuted ? (
                      <MicOff size={20} color={theme.colors.warning} />
                    ) : (
                      <Mic size={20} color={theme.colors.accent} />
                    )}
                  </View>
                )}
              />
              <View style={styles.voiceControls}>
                {call.joined ? (
                  <>
                    <MostButton
                      icon={
                        call.muted || call.interrupted ? (
                          <MicOff size={22} color={theme.colors.text} />
                        ) : (
                          <Mic size={22} color={theme.colors.text} />
                        )
                      }
                      onPress={call.toggleMute}
                    >
                      {call.interrupted
                        ? t('chat.voiceResume')
                        : call.muted
                          ? t('chat.voiceUnmute')
                          : t('chat.voiceMute')}
                    </MostButton>
                    {call.canChooseSpeaker ? (
                      <MostButton
                        icon={
                          call.speaker ? (
                            <Volume2 size={22} color={theme.colors.text} />
                          ) : call.headset ? (
                            <Headphones size={22} color={theme.colors.text} />
                          ) : (
                            <Ear size={22} color={theme.colors.text} />
                          )
                        }
                        onPress={call.toggleSpeaker}
                      >
                        {t(
                          call.speaker
                            ? 'chat.voiceSpeaker'
                            : call.headset
                              ? 'chat.voiceHeadset'
                              : 'chat.voiceEarpiece'
                        )}
                      </MostButton>
                    ) : null}
                    <MostButton
                      icon={
                        <PhoneOff size={22} color={theme.colors.onAccent} />
                      }
                      onPress={() => {
                        call.leave()
                        setCallSheetOpen(false)
                      }}
                      variant="danger"
                    >
                      {t('chat.voiceLeave')}
                    </MostButton>
                  </>
                ) : (
                  <MostButton
                    disabled={call.connecting}
                    icon={<PhoneCall size={22} color={theme.colors.onAccent} />}
                    onPress={() => void call.join()}
                    variant="primary"
                  >
                    {call.connecting
                      ? t('chat.voiceConnecting')
                      : t('chat.voiceJoin')}
                  </MostButton>
                )}
              </View>
            </SafeAreaView>
            <FeedbackModalHost />
          </Modal>
          <Modal
            animationType="slide"
            onDismiss={() => {
              const action = pendingSheetActionRef.current
              pendingSheetActionRef.current = null
              action?.()
            }}
            onRequestClose={() => setActionSheetOpen(false)}
            transparent
            visible={actionSheetOpen}
          >
            <View style={styles.sheetOverlay}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('common.close')}
                onPress={() => setActionSheetOpen(false)}
                style={styles.sheetBackdrop}
              />
              <BottomSheetCard style={styles.sheetCard}>
                <Text style={styles.sheetTitle}>{t('chat.moreTitle')}</Text>
                <View style={styles.actionOptions}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('chat.voiceRoom')}
                    onPress={() => {
                      if (requireSignIn()) setActionSheetOpen(false)
                      else runAfterSheetClose(() => setCallSheetOpen(true))
                    }}
                    style={({ pressed }) => [
                      styles.actionOption,
                      pressed ? styles.pressed : null,
                    ]}
                  >
                    <PhoneCall size={22} color={theme.colors.accent} />
                    <Text style={styles.actionOptionLabel}>
                      {t('chat.voiceRoom')}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('chat.attach')}
                    onPress={() => {
                      runAfterSheetClose(() => void sendAttachment())
                    }}
                    style={({ pressed }) => [
                      styles.actionOption,
                      pressed ? styles.pressed : null,
                    ]}
                  >
                    <FileText size={22} color={theme.colors.accent} />
                    <Text style={styles.actionOptionLabel}>
                      {t('chat.fileAction')}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('chat.cameraAction')}
                    onPress={() => {
                      runAfterSheetClose(() => void sendAttachment('camera'))
                    }}
                    style={({ pressed }) => [
                      styles.actionOption,
                      pressed ? styles.pressed : null,
                    ]}
                  >
                    <Camera size={22} color={theme.colors.info} />
                    <Text style={styles.actionOptionLabel}>
                      {t('chat.cameraAction')}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('chat.photosAction')}
                    onPress={() => {
                      runAfterSheetClose(() => void sendAttachment('photos'))
                    }}
                    style={({ pressed }) => [
                      styles.actionOption,
                      pressed ? styles.pressed : null,
                    ]}
                  >
                    <ImageIcon size={22} color={theme.colors.accent} />
                    <Text style={styles.actionOptionLabel}>
                      {t('chat.photosAction')}
                    </Text>
                  </Pressable>
                </View>
                <MostButton
                  onPress={() => setActionSheetOpen(false)}
                  style={styles.sheetCancel}
                  variant="ghost"
                >
                  {t('common.cancel')}
                </MostButton>
              </BottomSheetCard>
            </View>
            <FeedbackModalHost />
          </Modal>
        </>
      )}
      <Modal
        animationType="slide"
        transparent
        visible={joinSheetOpen && active}
        onRequestClose={() => setJoinSheetOpen(false)}
      >
        <KeyboardAvoidingView
          // Padding keeps the modal frame stable while the keyboard moves.
          behavior="padding"
          style={styles.sheetOverlay}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('common.close')}
            onPress={() => setJoinSheetOpen(false)}
            style={styles.sheetBackdrop}
          />
          <BottomSheetCard style={styles.sheetCard}>
            <Text accessibilityRole="header" style={styles.sheetTitle}>
              {t('chat.joinChannel')}
            </Text>
            <Text style={styles.emptyBody}>{t('chat.joinChannelHint')}</Text>
            <MostTextInput
              accessibilityLabel={t('chat.channelPlaceholder')}
              value={channelInput}
              onChangeText={setChannelInput}
              onSubmitEditing={() => {
                if (!loading && conversation.ready) void joinChannel()
              }}
              placeholder={t('chat.channelPlaceholder')}
              autoCapitalize="none"
              autoCorrect={false}
              autoFocus
            />
            {!channelInput.trim() ? (
              <Text style={styles.emptyBody}>
                {t('chat.channelPlaceholder')}
              </Text>
            ) : !parseChatChannelInput(channelInput) ? (
              <Text accessibilityRole="alert" style={styles.emptyBody}>
                {t('chat.invalidChannelLink')}
              </Text>
            ) : null}
            {isChannelCredential(channelInput) ? (
              <Text style={styles.emptyBody}>{t('chat.randomIdHint')}</Text>
            ) : null}
            {randomIdFailed ? (
              <Text accessibilityRole="alert" style={styles.emptyBody}>
                {t('chat.randomIdFailed')}
              </Text>
            ) : null}
            <MostButton
              disabled={loading}
              onPress={() => {
                try {
                  setChannelInput(createRandomChannelId(getRandomValues))
                  setRandomIdFailed(false)
                } catch {
                  setRandomIdFailed(true)
                }
              }}
            >
              {t('chat.randomId')}
            </MostButton>
            <MostButton
              disabled={
                loading ||
                !conversation.ready ||
                !parseChatChannelInput(channelInput)
              }
              onPress={() => void joinChannel()}
              variant="primary"
            >
              {loading ? (
                <ActivityIndicator color={theme.colors.onAccent} />
              ) : (
                t('chat.join')
              )}
            </MostButton>
            <MostButton onPress={() => setJoinSheetOpen(false)} variant="ghost">
              {t('common.cancel')}
            </MostButton>
          </BottomSheetCard>
        </KeyboardAvoidingView>
        <FeedbackModalHost />
      </Modal>
      {active && sharingChannel ? (
        <ChannelShareSheet
          key={`${conversationScope}:${sharingChannel.name}`}
          channel={sharingChannel}
          members={sharingMembers}
          membersFailed={
            memberProfiles.channel === sharingChannel.name &&
            memberProfiles.failed
          }
          ownAddress={ownAddress}
          blockedUsers={Object.entries(blockedAuthors).map(
            ([author, name]) => ({ author, name })
          )}
          onUnblock={author =>
            conversation.update(state => unblockAuthor(state, author))
          }
          getPersonProps={getPersonProps(sharingChannel.name)}
          onSaveRemark={async remark => {
            const name = sharingChannel.name
            if (localMode) {
              if (!bridge.setChannelRemark)
                throw new Error(t('contacts.actionUnavailable'))
              await bridge.setChannelRemark({ channelName: name, remark })
            } else {
              if (!api) throw new Error(t('contacts.actionUnavailable'))
              await api.setChannelRemark(name, remark)
            }
            setChannels(current =>
              current.map(item =>
                item.name === name ? { ...item, remark } : item
              )
            )
          }}
          onClose={() => setShareRequest(null)}
        />
      ) : null}
      {active && forwarding ? (
        <ForwardSheet
          channels={getConversationSummaries(
            channels,
            channelMessages,
            conversation.state,
            identity?.address || snapshot.node.userAddress || ''
          )}
          preview={
            forwardedAttachment
              ? toShareableAttachment(forwardedAttachment).fileName
              : forwarding.content
          }
          onForward={(name, attempt) =>
            forwardMessage(forwarding, name, attempt)
          }
          onClose={() => setForwarding(null)}
        />
      ) : null}
      {active && shownPerson ? (
        <Modal
          transparent
          animationType="slide"
          onRequestClose={() => setShownPerson(null)}
        >
          <KeyboardAvoidingView behavior="padding" style={styles.sheetOverlay}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('common.close')}
              onPress={() => setShownPerson(null)}
              style={styles.sheetBackdrop}
            />
            <BottomSheetCard style={[styles.sheetCard, styles.personSheet]}>
              <ScrollView keyboardShouldPersistTaps="handled">
                <PersonCard
                  {...getPersonProps(channel)(shownPerson)}
                  onClose={() => setShownPerson(null)}
                />
              </ScrollView>
            </BottomSheetCard>
          </KeyboardAvoidingView>
          <FeedbackModalHost />
        </Modal>
      ) : null}
    </KeyboardAvoidingView>
  )
}

function chatStyles(
  theme: ReturnType<typeof useMostBoxTheme>,
  draftHeight: number
) {
  const { colors, radii } = theme
  return StyleSheet.create({
    container: { flex: 1, paddingHorizontal: 14, paddingTop: 10 },
    detailContainer: { paddingHorizontal: 0, paddingTop: 0 },
    listHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 8,
    },
    listTitle: {
      flex: 1,
      minWidth: 0,
      color: colors.text,
      fontSize: 23,
      fontWeight: '700',
    },
    searchRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 8,
      backgroundColor: colors.surfaceSubtle,
      borderRadius: radii.small,
      paddingHorizontal: 12,
      marginVertical: 8,
    },
    searchInput: {
      flex: 1,
      backgroundColor: 'transparent',
      borderWidth: 0,
      minHeight: 42,
      paddingHorizontal: 0,
    },
    pinnedRow: { backgroundColor: colors.surfaceSubtle },
    draftLabel: { color: colors.danger },
    unreadBadge: {
      position: 'absolute',
      top: -5,
      right: -5,
      minWidth: 18,
      height: 18,
      paddingHorizontal: 4,
      borderRadius: 9,
      backgroundColor: colors.danger,
      alignItems: 'center',
      justifyContent: 'center',
    },
    unreadBadgeText: {
      color: colors.onAccent,
      fontSize: 10,
      fontWeight: '700',
    },
    channelInput: {
      backgroundColor: colors.surfaceSubtle,
      borderColor: colors.border,
      borderRadius: radii.small,
      flex: 1,
      minHeight: 44,
    },
    channelListView: { flexGrow: 0, height: 42 },
    channelListCard: {
      backgroundColor: colors.background,
      flex: 1,
      minHeight: 180,
      overflow: 'hidden',
    },
    channelList: { paddingVertical: 4 },
    channelListRow: {
      flexDirection: 'row',
      alignItems: 'center',
      borderBottomColor: colors.border,
      borderBottomWidth: StyleSheet.hairlineWidth,
    },
    channelRow: {
      flex: 1,
      alignItems: 'center',
      flexDirection: 'row',
      gap: 10,
      minHeight: 72,
      paddingHorizontal: 4,
      paddingVertical: 8,
    },
    channelAvatar: {
      alignItems: 'center',
      backgroundColor: colors.accentSoft,
      borderRadius: 10,
      height: 48,
      justifyContent: 'center',
      width: 48,
    },
    channelRowText: { flex: 1, gap: 4, minWidth: 0 },
    channelPreview: { color: colors.textSecondary, fontSize: 12 },
    channelMeta: { alignItems: 'flex-end', gap: 4 },
    channelTime: { color: colors.textMuted, fontSize: 10 },
    channelChevron: { color: colors.textMuted, fontSize: 20 },
    detailHeader: {
      alignItems: 'center',
      flexDirection: 'row',
      minHeight: 42,
      paddingHorizontal: 14,
    },
    backButton: {
      alignItems: 'center',
      height: 38,
      justifyContent: 'center',
      width: 38,
    },
    detailTitle: {
      color: colors.text,
      flex: 1,
      fontSize: 17,
      fontWeight: '700',
      textAlign: 'center',
    },
    detailActions: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 3,
      justifyContent: 'flex-end',
      minWidth: 76,
    },
    detailActionButton: {
      alignItems: 'center',
      height: 36,
      justifyContent: 'center',
      width: 32,
    },
    detailActionCount: { color: colors.textSecondary, fontSize: 11 },
    detailHeaderSpacer: { width: 38 },
    pressed: { opacity: 0.65 },
    voiceError: { color: colors.danger, fontSize: 12 },
    detailVoiceError: { paddingHorizontal: 14 },
    channelChip: {
      ...getGlassSurfaceStyle(theme, 'subtle'),
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    channelChipActive: {
      backgroundColor: colors.accentSoft,
      borderColor: colors.accent,
    },
    channelText: { color: colors.text, fontSize: 15, fontWeight: '600' },
    channelTextActive: { color: colors.accent, fontWeight: '700' },
    messagesCard: {
      backgroundColor: colors.background,
      flex: 1,
      minHeight: 180,
      overflow: 'hidden',
    },
    detailMessagesCard: {
      backgroundColor: 'transparent',
      borderColor: 'transparent',
      borderRadius: 0,
      borderWidth: 0,
    },
    messages: { padding: 12, gap: 10, flexGrow: 1 },
    latestButton: { alignSelf: 'center', marginVertical: 4 },
    connectionNotice: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 14,
      paddingVertical: 8,
      backgroundColor: colors.surfaceSubtle,
    },
    connectionNoticeText: {
      flex: 1,
      fontSize: 12,
      color: colors.textSecondary,
    },
    presenceDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.success,
    },
    deliveryNote: { fontSize: 11, color: colors.textMuted },
    messageRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
    messageRowMine: { flexDirection: 'row-reverse' },
    messageBody: {
      maxWidth: '76%',
      flexShrink: 1,
      alignItems: 'flex-start',
      gap: 4,
    },
    messageBodyMine: { alignItems: 'flex-end' },
    message: {
      backgroundColor: colors.surfaceSubtle,
      borderRadius: 5,
      maxWidth: '100%',
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    messageMine: { backgroundColor: '#95ec69' },
    messageMineText: { color: '#152515' },
    bubbleTail: {
      position: 'absolute',
      top: 13,
      width: 0,
      height: 0,
      borderTopWidth: 5,
      borderBottomWidth: 5,
      borderTopColor: 'transparent',
      borderBottomColor: 'transparent',
    },
    bubbleTailOther: {
      left: -5,
      borderRightWidth: 6,
      borderRightColor: colors.surfaceSubtle,
    },
    bubbleTailMine: {
      right: -5,
      borderLeftWidth: 6,
      borderLeftColor: '#95ec69',
    },
    fileTailOther: { borderRightColor: colors.surfaceSolid },
    fileTailMine: { borderLeftColor: colors.surfaceSolid },
    author: { color: colors.textMuted, fontSize: 12, marginBottom: 1 },
    fileMessage: { backgroundColor: colors.surfaceSolid, width: 240 },
    imageMessage: {
      backgroundColor: 'transparent',
      paddingHorizontal: 0,
      paddingVertical: 0,
    },
    attachmentButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      minHeight: 64,
    },
    fileInfo: { flex: 1, minWidth: 0 },
    fileIcon: {
      width: 44,
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceSubtle,
      borderRadius: 4,
    },
    attachmentName: { color: colors.text, fontSize: 15, lineHeight: 21 },
    attachmentDetails: { color: colors.textMuted, fontSize: 12, marginTop: 5 },
    attachmentAction: { color: colors.accent, fontSize: 12, marginTop: 5 },
    content: { color: colors.text, fontSize: 16, lineHeight: 24 },
    timestamp: {
      color: colors.textMuted,
      fontSize: 12,
      textAlign: 'center',
      marginTop: 8,
      marginBottom: 18,
    },
    mention: { color: colors.accent },
    mentionSelf: { color: colors.accent, fontWeight: '700' },
    mentionMine: { fontWeight: '700' },
    mentionList: {
      borderTopColor: colors.border,
      borderTopWidth: 1,
      flexGrow: 0,
      maxHeight: 216,
    },
    mentionOption: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 10,
      minHeight: 48,
      paddingHorizontal: 14,
      paddingVertical: 6,
    },
    mentionName: { color: colors.text, flex: 1, fontSize: 15 },
    composer: {
      alignItems: 'flex-end',
      borderTopColor: colors.border,
      borderTopWidth: 1,
      flexDirection: 'row',
      gap: 8,
      paddingHorizontal: 10,
      paddingVertical: 8,
    },
    draft: {
      flex: 1,
      minHeight: 42,
      height: draftHeight,
      maxHeight: 240,
      textAlignVertical: 'top',
      lineHeight: 22,
      paddingVertical: 9,
    },
    composerIconButton: {
      alignItems: 'center',
      height: 42,
      justifyContent: 'center',
      width: 34,
    },
    voiceMessageButton: {
      alignItems: 'center',
      backgroundColor: colors.surfaceSubtle,
      borderColor: colors.border,
      borderRadius: radii.small,
      borderWidth: 1,
      flex: 1,
      height: 42,
      justifyContent: 'center',
    },
    voiceMessageButtonActive: {
      backgroundColor: colors.accentSoft,
      borderColor: colors.accent,
    },
    voiceMessageText: {
      color: colors.text,
      fontSize: 14,
      fontWeight: '600',
    },
    emojiPanel: {
      backgroundColor: colors.surface,
      borderTopColor: colors.border,
      borderTopWidth: 1,
      alignSelf: 'stretch',
      height: 240,
      flexGrow: 0,
      flexShrink: 0,
    },
    emojiGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      paddingHorizontal: 8,
      paddingVertical: 8,
    },
    emojiButton: {
      alignItems: 'center',
      height: 48,
      justifyContent: 'center',
      width: 48,
    },
    emoji: { fontSize: 24 },
    sheetOverlay: {
      backgroundColor: colors.overlay,
      flex: 1,
      justifyContent: 'flex-end',
    },
    sheetBackdrop: StyleSheet.absoluteFill,
    sheetCard: {
      width: '100%',
      maxWidth: '100%',
      borderTopLeftRadius: radii.large,
      borderTopRightRadius: radii.large,
      gap: 14,
      paddingBottom: 24,
      paddingHorizontal: 18,
      paddingTop: 18,
    },
    personSheet: { maxHeight: '92%' },
    sheetTitle: {
      color: colors.text,
      fontSize: 17,
      fontWeight: '700',
      textAlign: 'center',
    },
    voiceScreen: {
      flex: 1,
      backgroundColor: colors.background,
      paddingHorizontal: 20,
    },
    voiceHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 12,
    },
    voiceTitle: {
      flex: 1,
      color: colors.text,
      fontSize: 20,
      fontWeight: '700',
    },
    voiceHint: {
      color: colors.textSecondary,
      textAlign: 'center',
      paddingVertical: 16,
    },
    voiceMembers: { flexGrow: 1, gap: 16, paddingVertical: 24 },
    voiceMember: { flexDirection: 'row', alignItems: 'center', gap: 16 },
    voiceAvatar: {
      backgroundColor: colors.accentSoft,
      borderRadius: radii.large,
      padding: 18,
    },
    voiceMemberText: { flex: 1, gap: 4 },
    voiceMemberName: { color: colors.text, fontSize: 16 },
    voiceMemberStatus: { color: colors.textSecondary, fontSize: 12 },
    voiceControls: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      gap: 12,
      paddingVertical: 32,
    },
    voiceBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: colors.accentSoft,
      padding: 12,
    },
    voiceBannerText: { color: colors.accent, fontSize: 13 },
    actionOptions: { gap: 1 },
    actionOption: {
      alignItems: 'center',
      borderBottomColor: colors.border,
      borderBottomWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
      gap: 12,
      minHeight: 54,
      paddingHorizontal: 8,
    },
    actionOptionLabel: { color: colors.text, fontSize: 14, fontWeight: '600' },
    sheetCancel: { marginTop: 2, width: '100%' },
    sendButton: {
      alignItems: 'center',
      backgroundColor: '#07c160',
      borderRadius: 7,
      height: 42,
      justifyContent: 'center',
      minWidth: 58,
      paddingHorizontal: 10,
    },
    sendLabel: { color: colors.onAccent, fontSize: 14, fontWeight: '600' },
    disabled: { opacity: 0.45 },
    loader: { marginTop: 16 },
    empty: {
      alignItems: 'center',
      flex: 1,
      gap: 10,
      justifyContent: 'center',
      padding: 24,
    },
    emptyInline: {
      alignItems: 'center',
      flex: 1,
      gap: 16,
      justifyContent: 'center',
    },
    emptyTitle: {
      color: colors.text,
      fontSize: 17,
      fontWeight: '700',
      textAlign: 'center',
    },
    emptyBody: {
      color: colors.textSecondary,
      fontSize: 14,
      textAlign: 'center',
    },
  })
}
