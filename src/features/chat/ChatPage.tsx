import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useMediaQuery } from '@mantine/hooks'
import { useNavigate } from '@tanstack/react-router'
import {
  ChevronRight,
  Copy,
  Forward,
  MessagesSquare,
  PhoneCall,
  X,
  Edit2,
  ExternalLink,
  Calendar,
  Hash,
  Plus,
  Settings,
  Search,
} from 'lucide-react'
import AppShell from '~/components/AppShell'
import {
  ChatAttachmentCard,
  getAttachmentBaseFileName,
} from '~/components/ChatAttachmentCard'
import {
  ChannelMemberGrid,
  ChatAttachmentBubble,
  ChatChannelNavItem,
  ChatFoldedEntryItem,
  ChatFoldedHeader,
  ChatComposer,
  ChatMessageItem,
  ChatSystemMessageItem,
  ChatTextBubble,
  type MessageMenuAnchor,
} from '~/components/ChatUi'
import FilePreviewOverlay from '~/components/FilePreviewOverlay'
import { CopyButton } from '~/components/CopyButton'
import { InputModal, ConfirmModal, ModalOverlay } from '~/components/ui'
import OpenSidebarButton from '~/components/OpenSidebarButton'
import { AppTop } from '~/components/AppTop'
import { LogoIcon } from '~/components/icons/LogoIcon'
import {
  api,
  getApiRequestHeaders,
  getBackendUrlExport,
  getRemoteInviteExport,
  getRemoteUrlExport,
} from '~server/src/utils/api'
import { buildChannelShareLink } from '~/lib/shareLink'
import { getApiErrorMessage } from '~/lib/apiError'
import { buildMostLink } from '~server/src/core/mostLink.js'
import { getCachedAvatar, useAvatarStyles } from '~/lib/avatarCache'
import { useAppStore } from '~/stores/useAppStore'
import { useUserStore } from '~/stores/userStore'
import {
  buildConnectHref,
  buildLoginHref,
  useRequireLogin,
  useRequireNode,
} from '~/lib/accessRedirect'
import { NodeCheckPending } from '~/components/NodeCheckPending'
import { useDisclosure } from '~/hooks'
import { useBlockedAuthors } from '~/hooks/useBlockedAuthors'
import { useChannelMessages } from '~/hooks/useChannelMessages'
import {
  channelApi,
  type Channel,
  type ChannelAttachment,
  type ChannelMemberProfile as PersistedChannelMemberProfile,
  type ChannelMention,
  type ChannelMessage,
  type ChannelPresence,
} from '~/lib/channelApi'
import { getFileSubtype, type FileSubtype } from '~/lib/filePreview'
import { useI18n } from '~/lib/i18n'
import { resolveAppearancePreference } from '~/lib/appearance'
import {
  getUserChannelProfile,
  getUserPresenceProfile,
} from '~/lib/userProfile'
import { selectLocalizedTag } from '~/lib/localizedTag'
import {
  getChannelMessageKey,
  isChannelMemberJoinedSystemMessage,
} from '~/lib/channelMessages.js'
import { useGlobalVoiceRoom } from '~/features/chat/GlobalVoiceRoom'
import { VoiceMessageRecorder } from '~/features/chat/VoiceMessageRecorder'
import { ChatRestoringIndicator } from '~/features/chat/ChatRestoringIndicator'
import {
  ChatInlineMedia,
  getInlineMediaKind,
} from '~/features/chat/ChatInlineMedia'
import { getLocalizedDownloadLinkValidationMessage } from '~/lib/i18n/downloadValidation'
import { shortAddress } from '~/lib/format'
import { buildProfileBody, isChannelId, signChatBody } from '~/lib/chatSigning'
import { copyText } from '~/lib/copyText'
import { ChatUserModal } from '~/features/chat/ChatUserModal'
import { ForwardModal } from '~/features/chat/ForwardModal'
import { MessageMenu } from '~/features/chat/MessageMenu'
import {
  isBlockedAuthor,
  withoutBlockedMessages,
} from '~server/src/core/chatBlocks.js'
import { toShareableAttachment } from '~server/src/core/chatReport.js'
import { saveFileWithProgress } from '~/lib/saveFileWithProgress'
import {
  applyBlockedChannelMessageReadState,
  applyHistoricalChannelMentionUnreadState,
  applyIncomingChannelMentionUnreadState,
  applyIncomingChannelMessageReadState,
  clearChannelMentionUnreadInMap,
  getChannelActivityTime,
  getChatReadStorageKey,
  getUnreadVisibility,
  hasUnreadChannelMention,
  hasUnreadChannelMessage,
  initializeChannelLastReadAt,
  markChannelReadInMap,
  readStoredChannelLastReadAt,
  writeStoredChannelLastReadAt,
} from '~/lib/chatUnread.js'
import {
  getChatDraftStorageKey,
  getDraftAfterSend,
  readStoredChatDrafts,
  setChatDraft,
  storeChatDraft,
} from '~/lib/chatDrafts.js'
import {
  shouldNotifyChatMessage,
  showChatNotification,
} from '~/lib/chatNotifications.js'
import { isChannelFolded, splitFoldedChannels } from '~/lib/chatFold.js'
import {
  createBurstDebounce,
  METADATA_REFRESH_MAX_WAIT_MS,
  METADATA_REFRESH_WAIT_MS,
} from '~/lib/burstDebounce'
import {
  completeMentionDraftFromTargets,
  finalizeMentionDraftForSend,
  getMentionTrigger,
  insertMentionIntoDraft,
  messageMentionsAddress,
  updateMentionDraft,
} from '~server/src/core/chatMentions.js'
import {
  fileApi,
  getPublishFileErrorMessage,
  getPublishFileLimitViolation,
} from '~/lib/fileApi'
import {
  CHANNEL_ID_MAX_LENGTH,
  CHANNEL_ID_MIN_LENGTH,
  CHANNEL_ID_REGEX,
  buildChatSharePath,
  createRandomChannelId,
  isChannelCredential,
  parseChatChannelInput,
} from '~server/src/core/chatRoom.js'
import {
  CHAT_FILE_ROOT,
  dedupeChannels,
  formatChannelMentionPreviewText,
  formatChannelMentionUnreadPreview,
  formatMentionCandidateLabel,
  getAttachmentKind,
  getBrowserAudioContextConstructor,
  getChannelId,
  getChannelKey,
  getChannelTitle,
  getLatestUnreadMentionMessage,
  getMentionCandidateBaseName,
  getRequestedChannelNameFromLocation,
  isMessageGroupContinuation,
  getSocketEventChannelKeys,
  hasAddressSuffix,
  normalizeMemberAddress,
  shouldShowChannelMentionUnread,
  stringifyMemberTag,
  type AttachmentDownloadState,
  type ChannelLastReadMap,
  type ChannelMentionUnreadMap,
  type ChannelMentionUnreadPreviewMap,
  type ComposerSelection,
  type DisplayedChannelMemberProfile,
  type MentionCandidate,
  type MentionDraft,
  type MentionTarget,
} from './chatPageModel'

const ATTACHMENT_CHECK_TIMEOUT_MS = 10000
const ATTACHMENT_CHECK_REQUEST_TIMEOUT_MS = ATTACHMENT_CHECK_TIMEOUT_MS + 2000
const CHAT_NOTIFICATION_SOUND_MIN_INTERVAL_MS = 1200
const CHANNEL_HISTORY_SYNC_DEBOUNCE_MS = 800
const CHANNEL_MENTION_UNREAD_SCAN_PAGE_SIZE = 100

/**
 * crypto.randomUUID only exists in secure contexts; a node's page opened over
 * plain HTTP on a LAN address is not one, but getRandomValues still works.
 */
function randomUuid() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0'))
  return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex.slice(6, 8).join('')}-${hex.slice(8, 10).join('')}-${hex.slice(10).join('')}`
}

/**
 * Only a chosen remote node goes into the link: a local node is reachable
 * only from this device.
 */
function getChannelShareLink(channelId: string, hasBackend: boolean | null) {
  if (typeof window === 'undefined') {
    return buildChannelShareLink({
      channelId,
      pageOrigin: '',
      remoteNode: null,
    })
  }
  const remoteUrl = getRemoteUrlExport().trim().replace(/\/+$/, '')
  const connectedUrl = getBackendUrlExport().trim().replace(/\/+$/, '')
  const usesRemoteNode =
    hasBackend === true && !!remoteUrl && remoteUrl === connectedUrl
  return buildChannelShareLink({
    channelId,
    pageOrigin: window.location.origin,
    remoteNode: usesRemoteNode
      ? { url: connectedUrl, invite: getRemoteInviteExport() }
      : null,
  })
}

function ChatPageContent() {
  useAvatarStyles()
  const navigate = useNavigate()
  const hasBackend = useAppStore(s => s.hasBackend)
  const activeBackendUrl = useAppStore(s => s.activeBackendUrl)
  const appearance = useAppStore(s => s.appearance)
  const prefersDark = useMediaQuery('(prefers-color-scheme: dark)')
  const resolvedAppearance = resolveAppearancePreference(
    appearance,
    prefersDark
  )
  const addToast = useAppStore(s => s.addToast)
  const userIdentity = useUserStore(s => s.identity)
  const [channels, setChannels] = useState<Channel[]>([])
  const [activeChannel, setActiveChannel] = useState<Channel | null>(null)
  const [requestedChannelName, setRequestedChannelName] = useState('')
  const [hasLoadedChannels, setHasLoadedChannels] = useState(false)
  const [channelSearchInput, setChannelSearchInput] = useState('')
  const [channelListView, setChannelListView] = useState<'main' | 'folded'>(
    'main'
  )
  const [channelDrafts, setChannelDrafts] = useState<Record<string, string>>({})
  const channelDraftsRef = useRef(channelDrafts)
  const notifySinceRef = useRef(Date.now())
  const openNotifiedChannelRef = useRef<(channelKey: string) => void>(() => {})
  const [channelMentions, setChannelMentions] = useState<ChannelMention[]>([])
  const [composerSelection, setComposerSelection] = useState<ComposerSelection>(
    { start: 0, end: 0 }
  )
  const [isComposerComposing, setIsComposerComposing] = useState(false)
  const [dismissedMentionTriggerKey, setDismissedMentionTriggerKey] =
    useState('')
  const [mentionSelectedIndex, setMentionSelectedIndex] = useState(-1)
  const [showOpenChannel, openChannelModal] = useDisclosure(false)
  const lastGeneratedChatIdRef = useRef('')
  const [openChatDefaultValue, setOpenChatDefaultValue] = useState('')
  const [myPeerId, setMyPeerId] = useState('')
  const [isOpeningChannel, setIsOpeningChannel] = useState(false)
  const [isLeavingChannel, setIsLeavingChannel] = useState(false)
  const [showLeaveChannelConfirm, leaveChannelModal] = useDisclosure(false)
  const [channelToLeave, setChannelToLeave] = useState<Channel | null>(null)
  const [channelToRename, setChannelToRename] = useState<Channel | null>(null)
  const [showChannelDetail, setShowChannelDetail] = useState(false)
  const [remarkInput, setRemarkInput] = useState('')
  const [isRenamingChannel, setIsRenamingChannel] = useState(false)
  const [previewItem, setPreviewItem] = useState<{
    cid: string
    fileName: string
    subtype: FileSubtype
  } | null>(null)
  const [isSendingChannelMessage, setIsSendingChannelMessage] = useState(false)
  const [isPublishingAttachment, setIsPublishingAttachment] = useState(false)
  const [attachmentDownloadStatus, setAttachmentDownloadStatus] = useState<
    Record<string, AttachmentDownloadState>
  >({})
  const [failedAttachment, setFailedAttachment] =
    useState<ChannelAttachment | null>(null)
  const [showAddressSuffix, setShowAddressSuffix] = useState(false)
  const { blockedAuthors, setAuthorBlocked } = useBlockedAuthors(
    userIdentity?.address
  )
  const [messageMenu, setMessageMenu] = useState<{
    message: ChannelMessage
    anchor: MessageMenuAnchor
    selectedText: string
  } | null>(null)
  const [forwardingMessage, setForwardingMessage] =
    useState<ChannelMessage | null>(null)
  const [shownUserAddress, setShownUserAddress] = useState('')
  const [hasInviteLogoError, setHasInviteLogoError] = useState(false)
  const [hasInviteFallbackLogoError, setHasInviteFallbackLogoError] =
    useState(false)
  const [channelLastReadAt, setChannelLastReadAt] =
    useState<ChannelLastReadMap>({})
  const [channelMentionUnread, setChannelMentionUnread] =
    useState<ChannelMentionUnreadMap>({})
  const [channelMentionUnreadPreview, setChannelMentionUnreadPreview] =
    useState<ChannelMentionUnreadPreviewMap>({})
  const [channelPresence, setChannelPresence] = useState<ChannelPresence[]>([])
  const [channelMemberProfiles, setChannelMemberProfiles] = useState<
    PersistedChannelMemberProfile[]
  >([])
  const [channelMemberProfilesLoadedKey, setChannelMemberProfilesLoadedKey] =
    useState('')
  const isInviteUser = userIdentity?.theme === 'st'
  const inviteTicketUrl =
    isInviteUser && userIdentity?.data ? userIdentity.data : ''
  const inviteBaseLogo = userIdentity?.logo || ''
  const channelShareLink = getChannelShareLink(
    activeChannel ? getChannelId(activeChannel) : '',
    hasBackend
  )
  const inviteDarkLogo =
    resolvedAppearance === 'dark' ? userIdentity?.logo_dark || '' : ''
  const invitePreferredLogo = inviteDarkLogo || inviteBaseLogo
  const inviteFallbackLogo =
    inviteDarkLogo && inviteBaseLogo && inviteDarkLogo !== inviteBaseLogo
      ? inviteBaseLogo
      : ''
  const inviteLogo =
    invitePreferredLogo && !hasInviteLogoError
      ? invitePreferredLogo
      : inviteFallbackLogo && !hasInviteFallbackLogoError
        ? inviteFallbackLogo
        : ''

  const channelMessagesRef = useRef<HTMLDivElement>(null)
  const channelMessagesEndRef = useRef<HTMLDivElement>(null)
  const attachmentInputRef = useRef<HTMLInputElement>(null)
  const channelComposerInputRef = useRef<HTMLTextAreaElement>(null)
  const activeChannelNameRef = useRef('')
  const autoJoinChannelAttemptsRef = useRef(new Set<string>())
  const previousBackendReadyRef = useRef(false)
  const notificationAudioContextRef = useRef<AudioContext | null>(null)
  const notificationAudioUnlockedRef = useRef(false)
  const lastNotificationSoundAtRef = useRef(0)
  const syncMessagesRef = useRef<
    (
      name?: string,
      options?: { replace?: boolean }
    ) => Promise<ChannelMessage[]>
  >(async () => [])
  const channelHistorySyncTimersRef = useRef(new Map<string, number>())
  const lastSubmittedMemberProfileKeyRef = useRef('')
  const mentionUnreadScanKeysRef = useRef(new Map<string, string>())
  const pendingAttachmentPreviewsRef = useRef(
    new Map<string, ChannelAttachment>()
  )
  const activeAttachmentDownloadsRef = useRef(new Set<string>())
  // Downloads started on their own (small images and voice): no toasts.
  const quietAttachmentTasksRef = useRef(new Set<string>())
  const autoReceiveQueueRef = useRef(Promise.resolve())
  const isSendingChannelMessageRef = useRef(false)
  const refreshChannelsRef = useRef<() => Promise<void>>(async () => {})
  // Socket events that change the channel list arrive in bursts: account sync
  // applies hundreds of records, and the node broadcasts channel:sync:available
  // to every open window for each remote writer core it opens (791 in 10s on
  // a restart). Refresh once per burst, or the node's rate limit kicks in.
  const [channelListRefresh] = useState(() =>
    createBurstDebounce(
      () => void refreshChannelsRef.current(),
      METADATA_REFRESH_WAIT_MS,
      METADATA_REFRESH_MAX_WAIT_MS
    )
  )
  // The same peer:online / sync:available bursts also reload the active
  // channel's presence and member profiles.
  const refreshActivePeersRef = useRef<() => void>(() => {})
  const [activePeersRefresh] = useState(() =>
    createBurstDebounce(
      () => refreshActivePeersRef.current(),
      METADATA_REFRESH_WAIT_MS,
      METADATA_REFRESH_MAX_WAIT_MS
    )
  )
  const isBackendReady = hasBackend === true
  const { t, compareStrings, formatDate, formatMessageTime, locale } = useI18n()
  const voiceRoom = useGlobalVoiceRoom()
  // Channel a voice message is being recorded in; leaving it drops the message.
  const [voiceMessageChannelKey, setVoiceMessageChannelKey] = useState('')
  const activeChannelKeyForVoice = activeChannel
    ? getChannelKey(activeChannel)
    : ''
  useEffect(
    () => setVoiceMessageChannelKey(''),
    [activeChannelKeyForVoice, userIdentity?.address]
  )

  const showApiError = useCallback(
    async (err: unknown, fallback: string) => {
      addToast(await getApiErrorMessage(err, fallback), 'error')
    },
    [addToast]
  )

  const channelReadStorageKey = useMemo(
    () => getChatReadStorageKey(userIdentity?.address),
    [userIdentity?.address]
  )

  const draftStorageKey = useMemo(
    () => getChatDraftStorageKey(userIdentity?.address),
    [userIdentity?.address]
  )

  useEffect(() => {
    channelDraftsRef.current = readStoredChatDrafts(draftStorageKey)
    setChannelDrafts(channelDraftsRef.current)
  }, [draftStorageKey])

  // A notification can be clicked after leaving the chat page.
  useEffect(
    () => () => {
      openNotifiedChannelRef.current = () => void navigate({ href: '/chat/' })
    },
    [navigate]
  )

  function updateChannelDraft(channelKey: string, draft: string) {
    channelDraftsRef.current = setChatDraft(
      channelDraftsRef.current,
      channelKey,
      draft
    )
    setChannelDrafts(channelDraftsRef.current)
    storeChatDraft(draftStorageKey, channelKey, draft)
  }

  useEffect(() => {
    mentionUnreadScanKeysRef.current.clear()
    setChannelMentionUnread({})
    setChannelMentionUnreadPreview({})
  }, [channelReadStorageKey])

  const markChannelRead = useCallback(
    (channelKey: string, timestamp = Date.now()) => {
      if (!channelKey) return
      setChannelMentionUnread(prev => {
        const result = clearChannelMentionUnreadInMap(prev, channelKey)
        return result.changed ? result.value : prev
      })
      setChannelMentionUnreadPreview(prev => {
        if (!prev[channelKey]) return prev
        const next = { ...prev }
        delete next[channelKey]
        return next
      })
      setChannelLastReadAt(prev => {
        const result = markChannelReadInMap(prev, channelKey, timestamp)
        if (!result.changed) return prev
        writeStoredChannelLastReadAt(channelReadStorageKey, result.value)
        return result.value
      })
    },
    [channelReadStorageKey]
  )

  const ensureNotificationAudioUnlocked = useCallback(() => {
    if (notificationAudioUnlockedRef.current) return
    if (typeof window === 'undefined') return
    const AudioContextConstructor = getBrowserAudioContextConstructor()
    if (!AudioContextConstructor) return

    try {
      const audioContext =
        notificationAudioContextRef.current || new AudioContextConstructor()
      notificationAudioContextRef.current = audioContext
      if (audioContext.state === 'suspended') {
        void audioContext.resume().catch(() => {})
      }
      notificationAudioUnlockedRef.current = true
    } catch {}
  }, [])

  const playChannelNotificationSound = useCallback(() => {
    if (!notificationAudioUnlockedRef.current) return
    const now = Date.now()
    if (
      now - lastNotificationSoundAtRef.current <
      CHAT_NOTIFICATION_SOUND_MIN_INTERVAL_MS
    ) {
      return
    }
    lastNotificationSoundAtRef.current = now

    const AudioContextConstructor = getBrowserAudioContextConstructor()
    if (!AudioContextConstructor) return

    try {
      const audioContext =
        notificationAudioContextRef.current || new AudioContextConstructor()
      notificationAudioContextRef.current = audioContext
      if (audioContext.state === 'suspended') {
        void audioContext.resume().catch(() => {})
        return
      }

      const gain = audioContext.createGain()
      gain.gain.setValueAtTime(0.0001, audioContext.currentTime)
      gain.gain.exponentialRampToValueAtTime(
        0.08,
        audioContext.currentTime + 0.015
      )
      gain.gain.exponentialRampToValueAtTime(
        0.0001,
        audioContext.currentTime + 0.18
      )
      gain.connect(audioContext.destination)
      ;[740, 980].forEach((frequency, index) => {
        const oscillator = audioContext.createOscillator()
        oscillator.type = 'sine'
        oscillator.frequency.setValueAtTime(frequency, audioContext.currentTime)
        oscillator.connect(gain)
        oscillator.start(audioContext.currentTime + index * 0.035)
        oscillator.stop(audioContext.currentTime + 0.16 + index * 0.035)
      })
    } catch {}
  }, [])

  const refreshChannelPresence = useCallback(
    async (channel = activeChannel) => {
      const channelKey = getChannelKey(channel)
      if (!channelKey || !isBackendReady) {
        setChannelPresence([])
        return
      }

      try {
        const presence = await channelApi.getChannelPresence(channelKey)
        if (activeChannelNameRef.current !== channelKey) return
        setChannelPresence(presence)
      } catch (err) {
        console.warn(
          '[Chat] Failed to fetch channel presence:',
          err instanceof Error ? err.message : err
        )
      }
    },
    [activeChannel, isBackendReady]
  )

  const refreshChannelMemberProfiles = useCallback(
    async (channel = activeChannel) => {
      const channelKey = getChannelKey(channel)
      if (!channelKey || !isBackendReady) {
        setChannelMemberProfiles([])
        setChannelMemberProfilesLoadedKey('')
        return
      }

      try {
        const profiles = await channelApi.getChannelMemberProfiles(channelKey)
        if (activeChannelNameRef.current !== channelKey) return
        setChannelMemberProfiles(profiles)
        setChannelMemberProfilesLoadedKey(channelKey)
      } catch (err) {
        console.warn(
          '[Chat] Failed to fetch channel member profiles:',
          err instanceof Error ? err.message : err
        )
      }
    },
    [activeChannel, isBackendReady]
  )

  const scheduleChannelHistorySync = useCallback(
    (channelKey = '') => {
      const activeChannelKey = activeChannelNameRef.current
      if (!channelKey || channelKey !== activeChannelKey || !isBackendReady) {
        return
      }

      const timers = channelHistorySyncTimersRef.current
      const existingTimer = timers.get(channelKey)
      if (existingTimer) {
        window.clearTimeout(existingTimer)
      }

      const timer = window.setTimeout(() => {
        timers.delete(channelKey)
        void syncMessagesRef.current(channelKey)
      }, CHANNEL_HISTORY_SYNC_DEBOUNCE_MS)
      timers.set(channelKey, timer)
    },
    [isBackendReady]
  )

  function handleChannelSocketEvent(event: string, data: any) {
    switch (event) {
      case 'channel:message': {
        const channelKey = data?.channelKey || data?.channel
        const message = data?.message as ChannelMessage | undefined
        const messageTime = Number(message?.timestamp) || Date.now()
        if (channelKey && isBlockedAuthor(blockedAuthors, message?.author)) {
          const activityTime = getChannelActivityTime(
            channels.find(item => getChannelKey(item) === channelKey)
          )
          setChannelLastReadAt(prev => {
            const result = applyBlockedChannelMessageReadState(prev, {
              channelName: channelKey,
              activityTime,
              messageTime,
            })
            if (!result.changed) return prev
            writeStoredChannelLastReadAt(channelReadStorageKey, result.value)
            return result.value
          })
          break
        }
        if (channelKey) {
          setChannels(prev =>
            prev.map(channel =>
              getChannelKey(channel) === channelKey
                ? {
                    ...channel,
                    lastMessageAt: new Date(messageTime).toISOString(),
                  }
                : channel
            )
          )
          setChannelMentionUnread(prev => {
            const result = applyIncomingChannelMentionUnreadState(prev, {
              channelName: channelKey,
              message,
              userAddress: userIdentity?.address,
            })
            return result.changed ? result.value : prev
          })
          if (
            shouldShowChannelMentionUnread(
              channelKey,
              message,
              userIdentity?.address
            )
          ) {
            const preview = formatChannelMentionUnreadPreview(message)
            if (preview) {
              setChannelMentionUnreadPreview(prev => {
                const previousPreview = prev[channelKey]
                if (
                  previousPreview &&
                  previousPreview.timestamp >= preview.timestamp
                ) {
                  return prev
                }
                return { ...prev, [channelKey]: preview }
              })
            }
          }
          if (
            shouldNotifyChatMessage({
              message,
              userAddress: userIdentity?.address,
              since: notifySinceRef.current,
              focused: !document.hidden && document.hasFocus(),
            })
          ) {
            const channel = channels.find(
              item => getChannelKey(item) === channelKey
            )
            if (channel) {
              showChatNotification({
                title: `MostBox · ${getChannelTitle(channel)}`,
                body: t(
                  messageMentionsAddress(message, userIdentity?.address)
                    ? 'chat.notification.mentionBody'
                    : 'chat.notification.body'
                ),
                tag: channelKey,
                onOpen: () => openNotifiedChannelRef.current(channelKey),
              })
            }
          }
          setChannelLastReadAt(prev => {
            const result = applyIncomingChannelMessageReadState(prev, {
              channelName: channelKey,
              messageTime,
              messageAuthor: message?.author,
              userAddress: userIdentity?.address,
            })
            if (result.changed) {
              writeStoredChannelLastReadAt(channelReadStorageKey, result.value)
            }
            if (result.notify) {
              playChannelNotificationSound()
            }
            return result.changed ? result.value : prev
          })
        }
        break
      }

      case 'channel:peer:online':
      case 'channel:sync:available': {
        const channelKeys = getSocketEventChannelKeys(data)
        const activeChannelKey = activeChannelNameRef.current
        channelListRefresh()
        if (channelKeys.includes(activeChannelKey)) {
          scheduleChannelHistorySync(activeChannelKey)
          activePeersRefresh()
        }
        break
      }

      case 'channel:member-profile': {
        const channelKey = data?.channelKey || data?.channel
        if (
          activeChannel &&
          (!channelKey || channelKey === getChannelKey(activeChannel))
        ) {
          void refreshChannelMemberProfiles(activeChannel)
        }
        break
      }

      case 'channel:presence': {
        const channelKey = data?.channelKey || data?.channel
        if (
          activeChannel &&
          (!channelKey || channelKey === getChannelKey(activeChannel))
        ) {
          void refreshChannelPresence(activeChannel)
        }
        break
      }

      case 'channel:joined':
      case 'channel:left':
        channelListRefresh()
        break

      case 'user:metadata:updated':
        if (data?.scope === 'channels') {
          channelListRefresh()
        }
        break

      case 'download:success': {
        const attachment = pendingAttachmentPreviewsRef.current.get(data.taskId)
        if (attachment) {
          pendingAttachmentPreviewsRef.current.delete(data.taskId)
          activeAttachmentDownloadsRef.current.delete(attachment.cid)
          const quiet = quietAttachmentTasksRef.current.delete(data.taskId)
          setAttachmentDownloadStatus(prev => ({
            ...prev,
            [attachment.cid]: {
              status: 'available',
              message: t('chat.attachment.previewAvailable'),
            },
          }))
          if (!quiet)
            addToast(
              t('chat.attachment.downloadCompleted', {
                fileName:
                  data.fileName ||
                  getAttachmentBaseFileName(attachment.fileName),
              }),
              'success'
            )
          // Images and voice show in the message once received.
          if (!getInlineMediaKind(attachment)) {
            openAttachmentPreview(
              attachment,
              data.fileName || attachment.fileName
            )
          }
        }
        break
      }

      case 'download:error':
      case 'download:cancelled': {
        const attachment = pendingAttachmentPreviewsRef.current.get(data.taskId)
        if (attachment) {
          pendingAttachmentPreviewsRef.current.delete(data.taskId)
          activeAttachmentDownloadsRef.current.delete(attachment.cid)
          const quiet = quietAttachmentTasksRef.current.delete(data.taskId)
          setAttachmentDownloadStatus(prev => ({
            ...prev,
            [attachment.cid]: {
              status: 'error',
              message:
                event === 'download:cancelled'
                  ? t('chat.attachment.downloadCancelled')
                  : data.error || t('chat.attachment.downloadFailed'),
            },
          }))
          if (!quiet)
            addToast(
              event === 'download:cancelled'
                ? t('chat.attachment.downloadCancelled')
                : data.error || t('chat.attachment.downloadFailed'),
              'error'
            )
        }
        break
      }
    }
  }

  const subscribedChannelNames = useMemo(
    () => channels.map(channel => getChannelKey(channel)),
    [channels]
  )
  const activeChannelKey = getChannelKey(activeChannel)
  const channelInput = channelDrafts[activeChannelKey] || ''
  const presenceProfile = useMemo(() => {
    if (!userIdentity) return {}
    return {
      ...getUserPresenceProfile(userIdentity),
      profileUpdatedAt: userIdentity.profileUpdatedAt,
    }
  }, [
    userIdentity?.avatar,
    userIdentity?.displayName,
    userIdentity?.profileUpdatedAt,
    userIdentity?.username,
  ])
  const activeVoiceRoomInfo = useMemo(() => {
    if (!activeChannel || !activeChannelKey) return null
    return {
      channelName: activeChannelKey,
      title: getChannelTitle(activeChannel),
    }
  }, [activeChannel, activeChannelKey])

  const {
    clearMessages: clearChannelMessages,
    hasOlderMessages,
    isLoadingOlder,
    loadOlderMessages,
    messages: loadedMessages,
    sendMessage: sendSharedChannelMessage,
    syncedChannelName: syncedChannelMessagesName,
    syncMessages,
  } = useChannelMessages({
    isReady: isBackendReady,
    enabled: Boolean(userIdentity),
    channelName: activeChannelKey,
    extraSubscribedChannelNames: subscribedChannelNames,
    peerId: myPeerId,
    waitForPeerId: true,
    onSyncError: err => showApiError(err, t('chat.error.messages')),
    onSocketEvent: handleChannelSocketEvent,
    onReconnect: () => {
      refreshChannels()
      if (activeChannel) {
        void refreshChannelPresence(activeChannel)
        void refreshChannelMemberProfiles(activeChannel)
      }
    },
    presenceEnabled: Boolean(activeChannel && userIdentity),
    presenceProfile,
  })

  const channelMessages = useMemo(
    () => withoutBlockedMessages(loadedMessages, blockedAuthors),
    [loadedMessages, blockedAuthors]
  )

  useEffect(() => {
    syncMessagesRef.current = syncMessages
  }, [syncMessages])

  useEffect(() => {
    refreshChannelsRef.current = refreshChannels
    refreshActivePeersRef.current = () => {
      if (!activeChannel) return
      void refreshChannelPresence(activeChannel)
      void refreshChannelMemberProfiles(activeChannel)
    }
  })

  useEffect(() => () => channelListRefresh.cancel(), [channelListRefresh])
  useEffect(() => () => activePeersRefresh.cancel(), [activePeersRefresh])

  useEffect(() => {
    if (!isBackendReady || !channelReadStorageKey || !userIdentity?.address) {
      return
    }
    if (channels.length === 0) return

    const readStateReady = channels.every(channel => {
      const channelKey = getChannelKey(channel)
      return !channelKey || channelLastReadAt[channelKey] !== undefined
    })
    if (!readStateReady) return

    const scanEntries = channels
      .map(channel => {
        const channelKey = getChannelKey(channel)
        const readAt = Number(channelLastReadAt[channelKey])
        const activityTime = getChannelActivityTime(channel)
        return { channelKey, readAt, activityTime }
      })
      .filter(({ channelKey, readAt, activityTime }) => {
        if (!channelKey) {
          if (channelKey) mentionUnreadScanKeysRef.current.delete(channelKey)
          return false
        }
        if (!Number.isFinite(readAt) || activityTime <= readAt) {
          mentionUnreadScanKeysRef.current.delete(channelKey)
          return false
        }
        if (channelMentionUnread[channelKey]) return false

        const scanKey = `${userIdentity.address}:${readAt}:${activityTime}`
        if (mentionUnreadScanKeysRef.current.get(channelKey) === scanKey) {
          return false
        }
        mentionUnreadScanKeysRef.current.set(channelKey, scanKey)
        return true
      })

    if (scanEntries.length === 0) return

    let cancelled = false
    const pendingKeys = new Set(scanEntries.map(entry => entry.channelKey))

    async function scanChannel({
      channelKey,
      readAt,
      activityTime,
    }: {
      channelKey: string
      readAt: number
      activityTime: number
    }) {
      let offset = 0
      let hasVisibleUnread = false
      let hasHiddenUnread = false
      while (!cancelled) {
        const messages = await channelApi.getChannelMessages(
          channelKey,
          CHANNEL_MENTION_UNREAD_SCAN_PAGE_SIZE,
          offset
        )
        if (cancelled) return

        const unread = getUnreadVisibility(messages, {
          lastReadAt: readAt,
          userAddress: userIdentity?.address,
          blocked: blockedAuthors,
        })
        hasVisibleUnread ||= unread.visible
        hasHiddenUnread ||= unread.hidden
        const shownMessages = withoutBlockedMessages(messages, blockedAuthors)
        const pageResult = applyHistoricalChannelMentionUnreadState(
          {},
          {
            channelName: channelKey,
            messages: shownMessages,
            userAddress: userIdentity?.address,
            lastReadAt: readAt,
          }
        )
        if (pageResult.value[channelKey]) {
          const preview = formatChannelMentionUnreadPreview(
            getLatestUnreadMentionMessage(
              shownMessages,
              readAt,
              userIdentity?.address
            )
          )
          setChannelMentionUnread(prev => {
            const result = applyHistoricalChannelMentionUnreadState(prev, {
              channelName: channelKey,
              messages: shownMessages,
              userAddress: userIdentity?.address,
              lastReadAt: readAt,
            })
            return result.changed ? result.value : prev
          })
          if (preview) {
            setChannelMentionUnreadPreview(prev => {
              const previousPreview = prev[channelKey]
              if (
                previousPreview &&
                previousPreview.timestamp >= preview.timestamp
              ) {
                return prev
              }
              return { ...prev, [channelKey]: preview }
            })
          }
          return
        }

        const oldestTimestamp = messages.reduce((oldest, message) => {
          const timestamp = Number(message?.timestamp)
          return Number.isFinite(timestamp)
            ? Math.min(oldest, timestamp)
            : oldest
        }, Number.POSITIVE_INFINITY)
        if (
          messages.length < CHANNEL_MENTION_UNREAD_SCAN_PAGE_SIZE ||
          oldestTimestamp === Number.POSITIVE_INFINITY ||
          oldestTimestamp <= readAt
        ) {
          // Everything new here is from blocked people: nothing to read.
          if (hasHiddenUnread && !hasVisibleUnread)
            markChannelRead(channelKey, activityTime)
          return
        }
        offset += CHANNEL_MENTION_UNREAD_SCAN_PAGE_SIZE
      }
    }

    async function scanChannels() {
      for (const entry of scanEntries) {
        if (cancelled) return
        try {
          await scanChannel(entry)
          if (!cancelled) pendingKeys.delete(entry.channelKey)
        } catch (err) {
          mentionUnreadScanKeysRef.current.delete(entry.channelKey)
          console.warn(
            '[Chat] Failed to scan channel mention unread:',
            err instanceof Error ? err.message : err
          )
        }
      }
    }

    void scanChannels()
    return () => {
      cancelled = true
      // Chats this run did not get to are scanned by the next one.
      for (const key of pendingKeys)
        mentionUnreadScanKeysRef.current.delete(key)
    }
  }, [
    blockedAuthors,
    markChannelRead,
    channelLastReadAt,
    channelMentionUnread,
    channelReadStorageKey,
    channels,
    isBackendReady,
    userIdentity?.address,
  ])

  useEffect(() => {
    const timers = channelHistorySyncTimersRef.current
    return () => {
      for (const timer of timers.values()) {
        window.clearTimeout(timer)
      }
      timers.clear()
    }
  }, [])

  const channelMembers = useMemo(() => {
    const membersByAuthor = new Map<string, DisplayedChannelMemberProfile>()

    // Blocked people stay listed, so they can be found and unblocked.
    loadedMessages.forEach((message, index) => {
      const address = String(message.author || '').trim()
      if (!address) return
      const key = address.toLowerCase()
      const timestamp = Number(message.timestamp) || 0
      const displayName = String(message.authorName || '').trim()
      const avatar = String(message.avatar || '').trim()
      const existing = membersByAuthor.get(key)

      if (!existing) {
        membersByAuthor.set(key, {
          address,
          displayName,
          ...(avatar ? { avatar } : {}),
          ...(message.authorTag ? { tag: message.authorTag } : {}),
          firstSeenAt: timestamp,
          lastSeenAt: timestamp,
          index,
        })
        return
      }

      if (timestamp >= existing.lastSeenAt) {
        existing.lastSeenAt = timestamp
        if (displayName) existing.displayName = displayName
        if (avatar) existing.avatar = avatar
        if (message.authorTag) existing.tag = message.authorTag
      }
    })

    return [...membersByAuthor.values()].sort((a, b) => {
      const timeDiff = a.firstSeenAt - b.firstSeenAt
      return timeDiff || a.index - b.index
    })
  }, [loadedMessages])

  const messageProfileByAddress = useMemo(() => {
    return new Map(
      channelMembers.map(member => [
        normalizeMemberAddress(member.address),
        member,
      ])
    )
  }, [channelMembers])

  const persistedProfileByAddress = useMemo(() => {
    const map = new Map<string, PersistedChannelMemberProfile>()
    channelMemberProfiles.forEach(profile => {
      const address = normalizeMemberAddress(profile.address)
      if (!address) return
      map.set(address, profile)
    })
    return map
  }, [channelMemberProfiles])

  const presenceByAddress = useMemo(() => {
    const map = new Map<string, ChannelPresence>()
    channelPresence.forEach(presence => {
      const address = normalizeMemberAddress(presence.address)
      if (!address || !presence.online) return
      map.set(address, presence)
    })
    return map
  }, [channelPresence])

  const displayedChannelMembers = useMemo(() => {
    const membersByAddress = new Map(messageProfileByAddress)
    channelMemberProfiles.forEach((profile, index) => {
      const address = normalizeMemberAddress(profile.address)
      if (!address) return
      const existing = membersByAddress.get(address)
      const profileTime = Number(profile.profileUpdatedAt) || Date.now()
      membersByAddress.set(address, {
        ...(existing || {
          address: profile.address,
          firstSeenAt: profileTime,
          lastSeenAt: profileTime,
          index: channelMembers.length + index,
        }),
        address: profile.address,
        displayName: profile.displayName || existing?.displayName || '',
        ...(profile.avatar || existing?.avatar
          ? { avatar: profile.avatar || existing?.avatar }
          : {}),
        tag: profile.tag,
        hasPersistedProfile: true,
        profileUpdatedAt: Number(profile.profileUpdatedAt) || undefined,
        firstSeenAt: existing?.firstSeenAt || profileTime,
        lastSeenAt: Math.max(existing?.lastSeenAt || 0, profileTime),
        index: existing?.index ?? channelMembers.length + index,
      })
    })
    channelPresence.forEach((presence, index) => {
      const address = normalizeMemberAddress(presence.address)
      if (!address) return
      const existing = membersByAddress.get(address)
      if (existing) {
        const lastSeen = presence.lastSeen || Date.now()
        membersByAddress.set(address, {
          ...existing,
          displayName: presence.displayName || existing.displayName,
          ...(presence.avatar || existing.avatar
            ? { avatar: presence.avatar || existing.avatar }
            : {}),
          tag: existing.tag,
          hasPersistedProfile: existing.hasPersistedProfile,
          profileUpdatedAt: existing.profileUpdatedAt,
          lastSeenAt: Math.max(existing.lastSeenAt, lastSeen),
        })
        return
      }
      membersByAddress.set(address, {
        address: presence.address,
        displayName: presence.displayName || '',
        ...(presence.avatar ? { avatar: presence.avatar } : {}),
        firstSeenAt: presence.lastSeen || Date.now(),
        lastSeenAt: presence.lastSeen || Date.now(),
        index: channelMembers.length + channelMemberProfiles.length + index,
      })
    })
    return [...membersByAddress.values()].sort((a, b) => {
      const timeDiff = a.firstSeenAt - b.firstSeenAt
      return timeDiff || a.index - b.index
    })
  }, [
    channelMemberProfiles,
    channelMembers,
    channelPresence,
    messageProfileByAddress,
  ])

  const onlineMemberAddressSet = useMemo(() => {
    return new Set(presenceByAddress.keys())
  }, [presenceByAddress])
  const currentUserAddress = normalizeMemberAddress(userIdentity?.address)

  useEffect(() => {
    if (
      !isBackendReady ||
      !activeChannelKey ||
      !userIdentity?.address ||
      channelMemberProfilesLoadedKey !== activeChannelKey
    ) {
      return
    }

    const desiredProfile = getUserChannelProfile(userIdentity)
    const desiredAuthor = userIdentity.address
    const persistedProfile = persistedProfileByAddress.get(currentUserAddress)
    const shouldSyncTag = userIdentity.tag !== undefined
    const displayNameMatches =
      (persistedProfile?.displayName || '') === desiredProfile.displayName
    const avatarMatches =
      (persistedProfile?.avatar || '') === (desiredProfile.avatar || '')
    const tagMatches =
      !shouldSyncTag ||
      stringifyMemberTag(persistedProfile?.tag) ===
        stringifyMemberTag(desiredProfile.tag)

    // Without profileUpdatedAt the node only holds what this client sent when
    // joining; other members learn the profile from a signed entry.
    if (
      persistedProfile?.profileUpdatedAt &&
      displayNameMatches &&
      avatarMatches &&
      tagMatches
    ) {
      return
    }
    if (!isChannelId(activeChannelKey)) return

    const submitKey = JSON.stringify([
      activeChannelKey,
      desiredAuthor,
      desiredProfile.displayName || '',
      desiredProfile.avatar || '',
      shouldSyncTag ? stringifyMemberTag(desiredProfile.tag) : 'tag:unchanged',
    ])
    if (lastSubmittedMemberProfileKeyRef.current === submitKey) {
      return
    }
    lastSubmittedMemberProfileKeyRef.current = submitKey

    let cancelled = false
    const profileBody = buildProfileBody({
      channelId: activeChannelKey,
      author: desiredAuthor,
      id: randomUuid(),
      displayName: desiredProfile.displayName,
      avatar: desiredProfile.avatar,
      ...(shouldSyncTag ? { tag: desiredProfile.tag ?? null } : {}),
    })
    const profilePayload = {
      channelName: activeChannelKey,
      signed: signChatBody(profileBody, userIdentity.device),
    }

    channelApi
      .updateChannelMemberProfile(profilePayload)
      .then(result => {
        if (cancelled || activeChannelNameRef.current !== activeChannelKey) {
          return
        }
        if (result.member) {
          setChannelMemberProfiles(prev => {
            const address = normalizeMemberAddress(result.member?.address)
            if (!address) return prev
            const exists = prev.some(
              item => normalizeMemberAddress(item.address) === address
            )
            return exists
              ? prev.map(item =>
                  normalizeMemberAddress(item.address) === address
                    ? (result.member as PersistedChannelMemberProfile)
                    : item
                )
              : [...prev, result.member as PersistedChannelMemberProfile]
          })
          setChannelMemberProfilesLoadedKey(activeChannelKey)
        } else {
          void refreshChannelMemberProfiles(activeChannel)
        }
      })
      .catch(err => {
        if (lastSubmittedMemberProfileKeyRef.current === submitKey) {
          lastSubmittedMemberProfileKeyRef.current = ''
        }
        console.warn(
          '[Chat] Failed to update channel member profile:',
          err instanceof Error ? err.message : err
        )
      })

    return () => {
      cancelled = true
    }
  }, [
    activeChannel,
    activeChannelKey,
    channelMemberProfilesLoadedKey,
    currentUserAddress,
    isBackendReady,
    persistedProfileByAddress,
    refreshChannelMemberProfiles,
    userIdentity?.address,
    userIdentity?.avatar,
    userIdentity?.displayName,
    userIdentity?.tag,
    userIdentity?.username,
  ])

  const allMentionTargets = useMemo<MentionTarget[]>(() => {
    const nameCounts = displayedChannelMembers.reduce((counts, member) => {
      const address = normalizeMemberAddress(member.address)
      if (!address) return counts
      const presence = presenceByAddress.get(address)
      const displayName = presence?.displayName || member.displayName
      const baseName = getMentionCandidateBaseName(displayName, member.address)
      const key = baseName.toLowerCase()
      counts.set(key, (counts.get(key) || 0) + 1)
      return counts
    }, new Map<string, number>())

    return displayedChannelMembers
      .map(member => {
        const address = normalizeMemberAddress(member.address)
        if (!address) return null
        const presence = presenceByAddress.get(address)
        const displayName = presence?.displayName || member.displayName
        const baseName = getMentionCandidateBaseName(
          displayName,
          member.address
        )
        return {
          address,
          label: formatMentionCandidateLabel({
            name: displayName,
            address: member.address,
            duplicateName: (nameCounts.get(baseName.toLowerCase()) || 0) > 1,
          }),
        }
      })
      .filter((target): target is MentionTarget => Boolean(target))
  }, [displayedChannelMembers, presenceByAddress])

  const composerMentionTargets = useMemo(
    () =>
      allMentionTargets.filter(
        target => normalizeMemberAddress(target.address) !== currentUserAddress
      ),
    [allMentionTargets, currentUserAddress]
  )

  function requireBackendReady() {
    if (isBackendReady) return true
    void navigate({ href: buildConnectHref() })
    return false
  }

  function requireLogin() {
    if (userIdentity) return true
    void navigate({ href: buildLoginHref() })
    return false
  }

  useEffect(() => {
    const updateRequestedChannelName = () => {
      setRequestedChannelName(getRequestedChannelNameFromLocation())
    }

    updateRequestedChannelName()
    window.addEventListener('popstate', updateRequestedChannelName)
    window.addEventListener('hashchange', updateRequestedChannelName)
    return () => {
      window.removeEventListener('popstate', updateRequestedChannelName)
      window.removeEventListener('hashchange', updateRequestedChannelName)
    }
  }, [])

  useEffect(() => {
    if (!userIdentity) return
    setRequestedChannelName(getRequestedChannelNameFromLocation())
  }, [userIdentity?.address])

  useEffect(() => {
    setChannelMentions([])
    setComposerSelection({ start: 0, end: 0 })
    setDismissedMentionTriggerKey('')
    setMentionSelectedIndex(0)
  }, [activeChannelKey])

  useEffect(() => {
    setHasInviteLogoError(false)
    setHasInviteFallbackLogoError(false)
  }, [invitePreferredLogo, inviteFallbackLogo])

  useEffect(() => {
    activeChannelNameRef.current = getChannelKey(activeChannel)
  }, [activeChannel])

  useEffect(() => {
    voiceRoom.setPreviewRoom(
      userIdentity && activeVoiceRoomInfo ? activeVoiceRoomInfo : null
    )
    return () => {
      voiceRoom.setPreviewRoom(null)
    }
  }, [activeVoiceRoomInfo, userIdentity, voiceRoom.setPreviewRoom])

  useEffect(() => {
    setChannelLastReadAt(readStoredChannelLastReadAt(channelReadStorageKey))
  }, [channelReadStorageKey])

  useEffect(() => {
    if (!channelReadStorageKey || channels.length === 0) return
    setChannelLastReadAt(prev => {
      const result = initializeChannelLastReadAt(prev, channels)
      if (result.changed) {
        writeStoredChannelLastReadAt(channelReadStorageKey, result.value)
      }
      return result.changed ? result.value : prev
    })
  }, [channelReadStorageKey, channels])

  useEffect(() => {
    window.addEventListener('pointerdown', ensureNotificationAudioUnlocked, {
      passive: true,
    })
    window.addEventListener('keydown', ensureNotificationAudioUnlocked)
    return () => {
      window.removeEventListener('pointerdown', ensureNotificationAudioUnlocked)
      window.removeEventListener('keydown', ensureNotificationAudioUnlocked)
    }
  }, [ensureNotificationAudioUnlocked])

  useEffect(() => {
    return () => {
      void notificationAudioContextRef.current?.close().catch(() => {})
      notificationAudioContextRef.current = null
      notificationAudioUnlockedRef.current = false
    }
  }, [])

  // Jump straight to the latest message when a chat opens; a smooth scroll
  // over the whole history gets cut short while the layout is still settling.
  // New messages in the open chat still scroll smoothly, unless the reader has
  // scrolled up to older ones.
  const lastScrolledChannelKeyRef = useRef('')
  const lastShownMessageKeyRef = useRef('')
  const lastScrollTopRef = useRef(0)
  const isFollowingLatestRef = useRef(true)
  // Distance from the bottom to keep when older messages are added on top.
  const keepBottomDistanceRef = useRef<number | null>(null)

  function handleChannelMessagesScroll(event: React.UIEvent<HTMLDivElement>) {
    const { scrollTop, scrollHeight, clientHeight } = event.currentTarget
    if (scrollHeight - scrollTop - clientHeight < 80) {
      isFollowingLatestRef.current = true
    } else if (scrollTop < lastScrollTopRef.current) {
      isFollowingLatestRef.current = false
    }
    lastScrollTopRef.current = scrollTop
  }

  async function handleLoadOlderMessages() {
    try {
      await loadOlderMessages(() => {
        const list = channelMessagesRef.current
        if (list)
          keepBottomDistanceRef.current = list.scrollHeight - list.scrollTop
      })
    } catch (err) {
      await showApiError(err, t('chat.error.messages'))
    }
  }

  useLayoutEffect(() => {
    const list = channelMessagesRef.current
    const distance = keepBottomDistanceRef.current
    keepBottomDistanceRef.current = null
    if (list && distance !== null) list.scrollTop = list.scrollHeight - distance
  }, [channelMessages])

  useEffect(() => {
    const channelKey = activeChannel ? getChannelKey(activeChannel) : ''
    const isNewChannel = channelKey !== lastScrolledChannelKeyRef.current
    // Messages load after the chat switches; count it as opened only once
    // they are on screen.
    if (channelMessages.length > 0)
      lastScrolledChannelKeyRef.current = channelKey
    const lastMessage = channelMessages.at(-1)
    const lastMessageKey = lastMessage ? getChannelMessageKey(lastMessage) : ''
    const isNewMessage = lastMessageKey !== lastShownMessageKeyRef.current
    lastShownMessageKeyRef.current = lastMessageKey
    if (!isNewChannel) {
      const isOwn =
        lastMessage?.author?.toLowerCase() ===
        userIdentity?.address.toLowerCase()
      if (!isNewMessage || !(isOwn || isFollowingLatestRef.current)) return
    }
    isFollowingLatestRef.current = true
    channelMessagesEndRef.current?.scrollIntoView({
      behavior: isNewChannel ? 'auto' : 'smooth',
    })
  }, [channelMessages])

  useEffect(() => {
    if (!isBackendReady) {
      setMyPeerId('')
      return
    }

    api
      .get('/api/node-id')
      .json<{ id: string }>()
      .then(d => setMyPeerId(d.id))
      .catch(err => {
        console.warn('[Chat] Failed to fetch node ID:', err.message)
        void showApiError(err, t('chat.error.nodeId'))
      })
  }, [isBackendReady, showApiError, t])

  useEffect(() => {
    if (isBackendReady && userIdentity) {
      setHasLoadedChannels(false)
      refreshChannels()
    } else {
      setHasLoadedChannels(false)
    }
  }, [hasBackend, isBackendReady, userIdentity?.address])

  useEffect(() => {
    if (activeChannel) {
      if (isBackendReady) {
        const activeChannelKey = getChannelKey(activeChannel)
        setChannelPresence([])
        setChannelMemberProfiles([])
        setChannelMemberProfilesLoadedKey('')
        void syncMessages(activeChannelKey, { replace: true })
        void refreshChannelPresence(activeChannel)
        void refreshChannelMemberProfiles(activeChannel)
      }
    } else {
      setChannelPresence([])
      setChannelMemberProfiles([])
      setChannelMemberProfilesLoadedKey('')
    }
  }, [
    activeChannel,
    isBackendReady,
    refreshChannelMemberProfiles,
    refreshChannelPresence,
    syncMessages,
  ])

  useEffect(() => {
    if (isBackendReady && !previousBackendReadyRef.current) {
      autoJoinChannelAttemptsRef.current.clear()
    }
    previousBackendReadyRef.current = isBackendReady
  }, [isBackendReady])

  useEffect(() => {
    if (!requestedChannelName) return

    if (!userIdentity || !isBackendReady || !hasLoadedChannels) return

    const found =
      channels.find(c => getChannelKey(c) === requestedChannelName) ||
      channels.find(c => getChannelId(c) === requestedChannelName)
    if (
      found &&
      (!activeChannel || getChannelKey(activeChannel) !== getChannelKey(found))
    ) {
      handleOpenChannel(found, { replaceHistory: true })
      return
    }

    if (
      found &&
      activeChannel &&
      getChannelKey(activeChannel) === getChannelKey(found) &&
      (activeChannel.createdAt !== found.createdAt ||
        activeChannel.coreKey !== found.coreKey ||
        activeChannel.lastMessageAt !== found.lastMessageAt ||
        activeChannel.pinned !== found.pinned ||
        activeChannel.remark !== found.remark ||
        activeChannel.type !== found.type)
    ) {
      setActiveChannel(found)
      return
    }

    if (found) return

    const attemptKey = `${userIdentity.address}:${requestedChannelName}`
    if (autoJoinChannelAttemptsRef.current.has(attemptKey)) return
    if (isOpeningChannel) return

    const validationError = getChannelNameValidationError(requestedChannelName)
    if (validationError) {
      addToast(validationError, 'error')
      return
    }
    autoJoinChannelAttemptsRef.current.add(attemptKey)

    void handleOpenChannelId(requestedChannelName, { replaceHistory: true })
  }, [
    channels,
    activeChannel,
    requestedChannelName,
    hasLoadedChannels,
    isBackendReady,
    isOpeningChannel,
    userIdentity?.address,
  ])

  useEffect(() => {
    if (userIdentity) return
    setChannels([])
    setHasLoadedChannels(false)
    setActiveChannel(null)
    setRequestedChannelName(getRequestedChannelNameFromLocation())
    setChannelToRename(null)
    clearChannelMessages()
    setMyPeerId('')
    setShowChannelDetail(false)
    setPreviewItem(null)
    setAttachmentDownloadStatus({})
    setChannelLastReadAt({})
    setChannelMentionUnread({})
    setChannelMentionUnreadPreview({})
    setChannelMemberProfiles([])
    setChannelMemberProfilesLoadedKey('')
    setChannelMentions([])
    setComposerSelection({ start: 0, end: 0 })
    setDismissedMentionTriggerKey('')
    setMentionSelectedIndex(0)
    activeAttachmentDownloadsRef.current.clear()
    pendingAttachmentPreviewsRef.current.clear()
  }, [clearChannelMessages, userIdentity?.address])

  function getChannelNameValidationError(name) {
    if (isChannelCredential(name)) return ''
    if (name.length < CHANNEL_ID_MIN_LENGTH) {
      return t('chat.validation.nameMin', {
        count: CHANNEL_ID_MIN_LENGTH,
      })
    }
    if (name.length > CHANNEL_ID_MAX_LENGTH) {
      return t('chat.validation.nameMax', {
        count: CHANNEL_ID_MAX_LENGTH,
      })
    }
    if (name.includes('.')) {
      return t('chat.validation.dotReserved')
    }
    if (!CHANNEL_ID_REGEX.test(name)) {
      return t('chat.validation.allowedChars')
    }
    return ''
  }

  async function refreshChannels() {
    if (!isBackendReady) {
      setHasLoadedChannels(false)
      return
    }
    try {
      const result = dedupeChannels(await channelApi.getChannels())
      setChannels(result)
      setActiveChannel(prev => {
        if (!prev) return prev
        const updated = result.find(
          channel => getChannelKey(channel) === getChannelKey(prev)
        )
        return updated || prev
      })
      setHasLoadedChannels(true)
    } catch (err) {
      setChannels([])
      setHasLoadedChannels(false)
      await showApiError(err, t('chat.error.channelList'))
    }
  }

  function openAttachmentPreview(
    attachment: ChannelAttachment,
    fileName = attachment.fileName
  ) {
    const subtype = getFileSubtype(fileName)
    setPreviewItem({
      cid: attachment.cid,
      fileName,
      subtype: subtype === 'file' ? attachment.kind : subtype,
    })
  }

  async function handleSavePreviewItem(item: {
    cid: string
    fileName: string
  }) {
    if (!requireLogin()) return
    if (!requireBackendReady()) return

    try {
      const result = await saveFileWithProgress({
        cid: item.cid,
        fileName: item.fileName,
        getFileDownloadUrl: fileApi.getFileDownloadUrl,
        getRequestHeaders: getApiRequestHeaders,
        loadFailedMessage: t('app.toast.getFileFailed'),
      })
      addToast(
        result.method === 'picker'
          ? t('app.toast.fileSaved')
          : t('app.toast.fileDownloaded'),
        'success'
      )
    } catch (err) {
      if (err.name !== 'AbortError') {
        addToast(t('app.saveFailedWithError', { error: err.message }), 'error')
      }
    }
  }

  async function checkAttachmentAvailability(attachment: ChannelAttachment) {
    const validationMessage = getLocalizedDownloadLinkValidationMessage(
      attachment.link,
      t
    )
    if (validationMessage) {
      setAttachmentDownloadStatus(prev => ({
        ...prev,
        [attachment.cid]: { status: 'error', message: validationMessage },
      }))
      return false
    }

    try {
      setAttachmentDownloadStatus(prev => ({
        ...prev,
        [attachment.cid]: { status: 'checking' },
      }))
      const checkResult = await fileApi.checkDownload(attachment.link, {
        timeout: ATTACHMENT_CHECK_TIMEOUT_MS,
        requestTimeout: ATTACHMENT_CHECK_REQUEST_TIMEOUT_MS,
      })
      setAttachmentDownloadStatus(prev => ({
        ...prev,
        [attachment.cid]: {
          status: checkResult.alreadyExists ? 'available' : 'ready',
          message: checkResult.alreadyExists
            ? t('chat.attachment.localAvailable')
            : t('chat.attachment.downloadAvailable'),
        },
      }))
      return true
    } catch {
      setAttachmentDownloadStatus(prev => ({
        ...prev,
        [attachment.cid]: {
          status: 'error',
          message: t('chat.attachment.noSeedsTitle'),
        },
      }))
      return false
    }
  }

  /**
   * A small image or voice message this node does not hold yet: receive it
   * without a tap, one at a time and without toasts. A failure shows on the
   * card, which keeps its retry.
   */
  function handleAutoReceiveAttachment(attachment: ChannelAttachment) {
    if (!userIdentity || !isBackendReady) return
    if (attachmentDownloadStatus[attachment.cid]) return
    autoReceiveQueueRef.current = autoReceiveQueueRef.current
      .then(async () => {
        if (activeAttachmentDownloadsRef.current.has(attachment.cid)) return
        if (await checkAttachmentAvailability(attachment)) {
          await startAttachmentDownload(attachment, { quiet: true })
        }
      })
      .catch(() => {})
  }

  async function handleRetryAttachmentCheck(attachment: ChannelAttachment) {
    setFailedAttachment(null)
    const ok = await checkAttachmentAvailability(attachment)
    if (ok) {
      await startAttachmentDownload(attachment)
    }
  }

  async function startAttachmentDownload(
    attachment: ChannelAttachment,
    { quiet = false }: { quiet?: boolean } = {}
  ) {
    if (activeAttachmentDownloadsRef.current.has(attachment.cid)) return
    activeAttachmentDownloadsRef.current.add(attachment.cid)
    setAttachmentDownloadStatus(prev => ({
      ...prev,
      [attachment.cid]: {
        status: 'downloading',
        message: t('chat.attachment.downloading'),
      },
    }))
    try {
      const result = await fileApi.downloadFile(attachment.link)
      if (result.alreadyExists || result.fileName) {
        activeAttachmentDownloadsRef.current.delete(attachment.cid)
        setAttachmentDownloadStatus(prev => ({
          ...prev,
          [attachment.cid]: {
            status: 'available',
            message: t('chat.attachment.previewAvailable'),
          },
        }))
        if (!getInlineMediaKind(attachment)) {
          openAttachmentPreview(
            { ...attachment, fileName: result.fileName || attachment.fileName },
            result.fileName || attachment.fileName
          )
        }
        return
      }

      if (result.taskId) {
        pendingAttachmentPreviewsRef.current.set(result.taskId, attachment)
        if (quiet) quietAttachmentTasksRef.current.add(result.taskId)
        else addToast(t('chat.attachment.downloadStarted'), 'success')
      }
    } catch {
      activeAttachmentDownloadsRef.current.delete(attachment.cid)
      setAttachmentDownloadStatus(prev => ({
        ...prev,
        [attachment.cid]: {
          status: 'error',
          message: t('chat.attachment.noSeedsTitle'),
        },
      }))
    }
  }

  async function handleOpenChannel(
    channel: Channel,
    options: { replaceHistory?: boolean } = {}
  ) {
    if (!requireLogin()) return
    if (!requireBackendReady()) return
    const channelKey = getChannelKey(channel)
    markChannelRead(
      channelKey,
      Math.max(getChannelActivityTime(channel), Date.now())
    )
    setActiveChannel(channel)
    const channelId = getChannelId(channel)
    setRequestedChannelName(channelId)
    if (options.replaceHistory) {
      window.history.replaceState({}, '', buildChatSharePath(channelId))
    } else {
      window.history.pushState({}, '', buildChatSharePath(channelId))
    }
  }

  async function handleLeaveChannel(
    channelKey: string,
    e?: React.MouseEvent<HTMLButtonElement>
  ) {
    if (e) e.stopPropagation()
    if (!requireLogin()) return
    if (!requireBackendReady()) return
    if (isLeavingChannel) return
    setIsLeavingChannel(true)
    try {
      await channelApi.leaveChannel(channelKey)
      updateChannelDraft(channelKey, '')
      if (getChannelKey(activeChannel) === channelKey) {
        setActiveChannel(null)
        setRequestedChannelName('')
        clearChannelMessages()
        window.history.pushState({}, '', '/chat/')
      }
      refreshChannels()
      leaveChannelModal.close()
      setChannelToLeave(null)
    } catch (err) {
      await showApiError(err, t('chat.error.leave'))
    } finally {
      setIsLeavingChannel(false)
    }
  }

  async function handleToggleChannelPin(channel: Channel) {
    if (!requireLogin()) return
    if (!requireBackendReady()) return
    const nextPinned = !channel.pinned
    const channelKey = getChannelKey(channel)
    try {
      const result = await channelApi.setChannelPinned(channelKey, nextPinned)
      setChannels(prev =>
        prev.map(item =>
          getChannelKey(item) === channelKey
            ? { ...item, pinned: result.pinned }
            : item
        )
      )
      setActiveChannel(prev =>
        prev && getChannelKey(prev) === channelKey
          ? { ...prev, pinned: result.pinned }
          : prev
      )
    } catch (err) {
      await showApiError(
        err,
        nextPinned ? t('chat.error.pin') : t('chat.error.unpin')
      )
    }
  }

  async function handleToggleChannelFold(channel: Channel) {
    if (!requireLogin()) return
    if (!requireBackendReady()) return
    const nextFolded = !isChannelFolded(channel)
    const channelKey = getChannelKey(channel)
    try {
      const result = await channelApi.setChannelFolded(channelKey, nextFolded)
      setChannels(prev =>
        prev.map(item =>
          getChannelKey(item) === channelKey
            ? { ...item, folded: result.folded }
            : item
        )
      )
      setActiveChannel(prev =>
        prev && getChannelKey(prev) === channelKey
          ? { ...prev, folded: result.folded }
          : prev
      )
    } catch (err) {
      await showApiError(
        err,
        nextFolded ? t('chat.error.fold') : t('chat.error.unfold')
      )
    }
  }

  openNotifiedChannelRef.current = channelKey => {
    const channel = channels.find(item => getChannelKey(item) === channelKey)
    if (channel) void handleOpenChannel(channel)
  }

  async function handleOpenChannelId(
    channelName: string,
    options: { replaceHistory?: boolean } = {}
  ) {
    const name = parseChatChannelInput(
      channelName,
      typeof window === 'undefined' ? undefined : window.location.origin
    )
    if (!name || isOpeningChannel) return
    const validationError = getChannelNameValidationError(name)
    if (validationError) {
      addToast(validationError, 'error')
      return
    }
    if (!requireLogin()) return
    if (!requireBackendReady()) return
    setIsOpeningChannel(true)
    try {
      const result = await channelApi.createChannel(
        name,
        'public',
        getUserChannelProfile(userIdentity)
      )
      const resultKey = result.channelKey || result.key || result.name || name
      const existingChannel = channels.find(
        channel => getChannelKey(channel) === resultKey
      )
      const joinedChannel: Channel = {
        ...existingChannel,
        name: result.name || name,
        channelId: result.channelId || result.name || name,
        channelKey:
          result.channelKey || result.key || existingChannel?.channelKey,
        type: result.type || existingChannel?.type || 'public',
        createdAt: result.createdAt || existingChannel?.createdAt,
        coreKey: result.coreKey || result.key || existingChannel?.coreKey,
        localWriterCoreKey:
          result.localWriterCoreKey || existingChannel?.localWriterCoreKey,
        writerCoreKeys:
          result.writerCoreKeys || existingChannel?.writerCoreKeys,
        remark: result.remark || existingChannel?.remark,
      }
      const joinedChannelKey = getChannelKey(joinedChannel)
      setChannels(prev =>
        prev.some(channel => getChannelKey(channel) === joinedChannelKey)
          ? prev.map(channel =>
              getChannelKey(channel) === joinedChannelKey
                ? { ...channel, ...joinedChannel }
                : channel
            )
          : [...prev, joinedChannel]
      )
      openChannelModal.close()
      await handleOpenChannel(joinedChannel, options)
      refreshChannels()
    } catch (err) {
      await showApiError(err, t('chat.error.open'))
    } finally {
      setIsOpeningChannel(false)
    }
  }

  function getOpenChannelValidationError(value: string) {
    const channelId = parseChatChannelInput(
      value,
      typeof window === 'undefined' ? undefined : window.location.origin
    )
    if (!channelId) return t('chat.validation.invalidShareLink')
    return getChannelNameValidationError(channelId)
  }

  function parseOpenChatInput(value: string) {
    return parseChatChannelInput(
      value,
      typeof window === 'undefined' ? undefined : window.location.origin
    )
  }

  // What confirming the join dialog will do with this input: open a chat we
  // already have, create the private chat we just generated, or join one.
  function getOpenChatIntent(value: string) {
    const channelId = parseOpenChatInput(value)
    if (!channelId) return 'join'
    if (channels.some(channel => getChannelId(channel) === channelId)) {
      return 'open'
    }
    if (channelId === lastGeneratedChatIdRef.current) return 'create'
    return isChannelCredential(channelId) ? 'join' : 'joinPublic'
  }

  function getOpenChatHint(value: string) {
    const intent = getOpenChatIntent(value)
    if (intent === 'open') return t('chat.open.hint.open')
    if (intent === 'create') return t('chat.open.hint.create')
    if (intent === 'joinPublic') return t('chat.open.hint.joinPublic')
    return t('chat.open.hint.join')
  }

  function getOpenChatConfirmText(value: string) {
    const intent = getOpenChatIntent(value)
    return intent === 'open'
      ? t('chat.open.confirm.open')
      : intent === 'create'
        ? t('chat.open.confirm.create')
        : t('chat.open.confirm')
  }

  function generateChannelId() {
    try {
      const channelId = createRandomChannelId()
      lastGeneratedChatIdRef.current = channelId
      return channelId
    } catch {
      addToast(t('chat.error.randomId'), 'error')
      return ''
    }
  }

  function handleShowOpenChatModal() {
    if (!requireLogin() || !requireBackendReady()) return
    const generatedChatId = generateChannelId()
    if (!generatedChatId) return
    setOpenChatDefaultValue(generatedChatId)
    openChannelModal.open()
  }

  async function sendChannelMessage(
    content: string,
    attachment?: ChannelAttachment,
    mentions: ChannelMention[] = [],
    targetChannel = activeChannel
  ) {
    if (!content.trim() || !targetChannel) return false
    if (!requireLogin()) return false
    if (!requireBackendReady()) return false
    const trimmedContent = content.trim()
    const targetKey = getChannelKey(targetChannel)

    try {
      const sentMessage = await sendSharedChannelMessage({
        channelName: targetKey,
        content: trimmedContent,
        attachment,
        mentions: !attachment && mentions.length > 0 ? mentions : undefined,
      })
      setChannels(prev =>
        prev.map(channel =>
          getChannelKey(channel) === targetKey
            ? {
                ...channel,
                lastMessageAt: new Date(
                  Number(sentMessage?.timestamp) || Date.now()
                ).toISOString(),
              }
            : channel
        )
      )
      if (sentMessage) {
        markChannelRead(targetKey, Number(sentMessage.timestamp) || Date.now())
      }
      return true
    } catch (err) {
      await showApiError(err, t('chat.error.send'))
      return false
    }
  }

  async function handleSendChannelMessage() {
    if (isSendingChannelMessageRef.current) return
    const finalized = finalizeMentionDraftForSend({
      content: channelInput,
      mentions: channelMentions,
    }) as MentionDraft
    const completed = completeMentionDraftFromTargets(
      finalized,
      composerMentionTargets
    ) as MentionDraft
    if (!completed.content) return
    const channelKey = activeChannelKey
    isSendingChannelMessageRef.current = true
    setIsSendingChannelMessage(true)
    try {
      const sent = await sendChannelMessage(
        completed.content,
        undefined,
        completed.mentions
      )
      if (!sent) return
      const rest = getDraftAfterSend(
        channelDraftsRef.current[channelKey],
        completed.content
      )
      updateChannelDraft(channelKey, rest || '')
      if (activeChannelNameRef.current !== channelKey) return
      setChannelMentions([])
      setComposerSelection({ start: 0, end: 0 })
      setDismissedMentionTriggerKey('')
      setMentionSelectedIndex(0)
    } finally {
      isSendingChannelMessageRef.current = false
      setIsSendingChannelMessage(false)
    }
  }

  function getChatAttachmentFileName(channelName: string, fileName: string) {
    return `${CHAT_FILE_ROOT}/${channelName}/${fileName}`
  }

  /** Resolves to whether every file was published and sent. */
  async function handleSelectAttachmentFiles(files: FileList | File[] | null) {
    if (!files || files.length === 0 || !activeChannel) return false
    if (!requireLogin()) return false
    if (!requireBackendReady()) return false
    if (isPublishingAttachment) return false

    setIsPublishingAttachment(true)
    let activePublishFileName = ''
    let allSent = true
    try {
      const publishPolicy = await fileApi.getNodePolicy().catch(() => null)
      for (const file of Array.from(files)) {
        activePublishFileName = file.name
        const limitMessage = getPublishFileLimitViolation(
          file,
          publishPolicy,
          t
        )
        if (limitMessage) {
          addToast(limitMessage, 'error')
          allSent = false
          continue
        }

        const targetFileName = getChatAttachmentFileName(
          getChannelId(activeChannel),
          file.name
        )
        const result = await fileApi.publishFile(file, targetFileName)
        const fileName = result.fileName || targetFileName
        const link = result.link || buildMostLink(result.cid, fileName)
        const attachment: ChannelAttachment = {
          kind: getAttachmentKind(file, fileName),
          cid: result.cid,
          fileName,
          link,
          mimeType: file.type || undefined,
          size: file.size,
        }
        if (!(await sendChannelMessage(link, attachment))) allSent = false
      }
    } catch (err) {
      allSent = false
      addToast(
        await getPublishFileErrorMessage(
          err,
          t('chat.error.attachmentSend'),
          t,
          activePublishFileName
        ),
        'error'
      )
    } finally {
      setIsPublishingAttachment(false)
    }
    return allSent
  }

  function handleRecordVoiceMessage() {
    if (!activeChannel || isPublishingAttachment) return
    if (!requireLogin()) return
    if (!requireBackendReady()) return
    if (voiceRoom.joined) {
      addToast(t('chat.voiceMessage.inCall'), 'info')
      return
    }
    setVoiceMessageChannelKey(getChannelKey(activeChannel))
  }

  async function handleOpenAttachment(attachment: ChannelAttachment) {
    if (!requireLogin()) return
    if (!requireBackendReady()) return
    const currentState = attachmentDownloadStatus[attachment.cid]
    if (
      currentState?.status === 'checking' ||
      currentState?.status === 'downloading'
    ) {
      return
    }

    if (currentState?.status === 'error') {
      setFailedAttachment(attachment)
      return
    }

    if (
      currentState?.status === 'ready' ||
      currentState?.status === 'available'
    ) {
      await startAttachmentDownload(attachment)
      return
    }

    if (!currentState) {
      const ok = await checkAttachmentAvailability(attachment)
      if (ok) {
        await startAttachmentDownload(attachment)
      }
      return
    }
  }

  async function updateChannelRemark(channel: Channel, nextRemark: string) {
    if (!requireLogin()) return
    if (!requireBackendReady()) return

    const channelKey = getChannelKey(channel)
    const result = await channelApi.setChannelRemark(channelKey, nextRemark)
    setChannels(prev =>
      prev.map(c =>
        getChannelKey(c) === channelKey ? { ...c, remark: result.remark } : c
      )
    )
    setActiveChannel(prev =>
      prev && getChannelKey(prev) === channelKey
        ? { ...prev, remark: result.remark }
        : prev
    )
    return result.remark
  }

  async function handleSetRemark() {
    if (!activeChannel) return
    try {
      await updateChannelRemark(activeChannel, remarkInput)
    } catch (err) {
      await showApiError(err, t('chat.error.remark'))
    }
  }

  async function handleRenameChannel(value: string) {
    if (!channelToRename || isRenamingChannel) return
    setIsRenamingChannel(true)
    try {
      await updateChannelRemark(channelToRename, value)
      setChannelToRename(null)
    } catch (err) {
      await showApiError(err, t('chat.error.rename'))
    } finally {
      setIsRenamingChannel(false)
    }
  }

  function openMessageMenu(message: ChannelMessage, anchor: MessageMenuAnchor) {
    const selection = window.getSelection()
    const isInside =
      selection &&
      anchor.element.contains(selection.anchorNode) &&
      anchor.element.contains(selection.focusNode)
    setMessageMenu({
      message,
      anchor,
      selectedText: isInside ? selection.toString() : '',
    })
  }

  async function handleCopyMessage(message: ChannelMessage, selected: string) {
    try {
      await copyText(
        selected ||
          (message.attachment
            ? toShareableAttachment(message.attachment).link
            : message.content)
      )
      addToast(t('common.copied'), 'success')
    } catch {
      addToast(t('common.copyFailed'), 'error')
    }
  }

  async function handleForwardMessage(
    message: ChannelMessage,
    channel: Channel
  ) {
    const attachment =
      message.attachment && toShareableAttachment(message.attachment)
    const sent = await sendChannelMessage(
      attachment?.link || message.content,
      attachment,
      [],
      channel
    )
    if (sent) addToast(t('chat.forward.sent'), 'success')
    return sent
  }

  function handleBlockedChange(
    address: string,
    name: string,
    blocked: boolean
  ) {
    try {
      setAuthorBlocked(address, name, blocked)
    } catch {
      addToast(t('chat.user.blockFailed'), 'error')
      return
    }
    // Which chats are unread, and who mentioned the user, is worked out again
    // from the messages that are still shown.
    mentionUnreadScanKeysRef.current.clear()
    setChannelMentionUnread({})
    setChannelMentionUnreadPreview({})
  }

  function renderMessageBubble(msg: ChannelMessage) {
    if (!msg.attachment) {
      return <ChatTextBubble>{renderMessageTextContent(msg)}</ChatTextBubble>
    }

    const attachment = msg.attachment
    const downloadState = attachmentDownloadStatus[attachment.cid]
    const downloadStatus = downloadState?.status
    const card = (
      <ChatAttachmentBubble>
        <ChatAttachmentCard
          attachment={attachment}
          status={downloadStatus}
          message={downloadState?.message}
          pending={msg.pending}
          onOpen={handleOpenAttachment}
        />
      </ChatAttachmentBubble>
    )
    const mediaKind = getInlineMediaKind(attachment)
    if (!mediaKind) return card

    return (
      <ChatInlineMedia
        key={attachment.cid}
        attachment={attachment}
        kind={mediaKind}
        enabled={isBackendReady && !msg.pending}
        reloadKey={`${activeBackendUrl}:${downloadStatus === 'available' ? 'available' : ''}`}
        getFileDownloadUrl={fileApi.getFileDownloadUrl}
        onOpenImage={item => openAttachmentPreview(item)}
        onAutoReceive={handleAutoReceiveAttachment}
        renderBubble={(kind, content) =>
          kind === 'audio' ? (
            <ChatTextBubble>{content}</ChatTextBubble>
          ) : (
            <ChatAttachmentBubble>{content}</ChatAttachmentBubble>
          )
        }
        fallback={card}
      />
    )
  }

  function formatDisplayName(name?: string, address?: string) {
    const displayName = String(name || '').trim()
    if (!displayName) return shortAddress(address) || 'Unknown'
    if (!showAddressSuffix) return displayName.replace(/#[a-fA-F0-9]{4}$/, '')
    if (hasAddressSuffix(displayName)) return displayName
    return address
      ? `${displayName}#${address.slice(-4).toUpperCase()}`
      : displayName
  }

  function getMessageDisplayAuthor(message: ChannelMessage) {
    const address = normalizeMemberAddress(message.author)
    const presence = presenceByAddress.get(address)
    const persistedProfile = persistedProfileByAddress.get(address)
    const messageProfile = messageProfileByAddress.get(address)
    return formatDisplayName(
      presence?.displayName ||
        persistedProfile?.displayName ||
        messageProfile?.displayName ||
        message.authorName,
      message.author
    )
  }

  function hasCurrentUserTag() {
    return userIdentity?.tag !== undefined
  }

  function getMemberDisplayTag(member?: DisplayedChannelMemberProfile | null) {
    const address = normalizeMemberAddress(member?.address)
    const persistedProfile = persistedProfileByAddress.get(address)
    if (persistedProfile) {
      return selectLocalizedTag(persistedProfile.tag, locale)
    }
    if (address && address === currentUserAddress && hasCurrentUserTag()) {
      return selectLocalizedTag(userIdentity?.tag, locale)
    }
    return selectLocalizedTag(member?.tag, locale)
  }

  function getMessageDisplayTag(message: ChannelMessage) {
    const address = normalizeMemberAddress(message.author)
    const persistedProfile = persistedProfileByAddress.get(address)
    if (persistedProfile) {
      return selectLocalizedTag(persistedProfile.tag, locale)
    }
    if (address && address === currentUserAddress && hasCurrentUserTag()) {
      return selectLocalizedTag(userIdentity?.tag, locale)
    }
    return selectLocalizedTag(message.authorTag, locale)
  }

  function handleChannelInputChange(
    value: string,
    selectionStart = value.length,
    selectionEnd = selectionStart
  ) {
    const draft = updateMentionDraft(
      { content: channelInput, mentions: channelMentions },
      value
    ) as MentionDraft
    updateChannelDraft(activeChannelKey, draft.content)
    setChannelMentions(draft.mentions)
    setComposerSelection({ start: selectionStart, end: selectionEnd })
    setDismissedMentionTriggerKey('')
  }

  function handleComposerSelectionChange(
    selectionStart: number,
    selectionEnd: number
  ) {
    setComposerSelection({ start: selectionStart, end: selectionEnd })
  }

  function focusComposerAt(caret: number) {
    window.requestAnimationFrame(() => {
      channelComposerInputRef.current?.focus()
      channelComposerInputRef.current?.setSelectionRange(caret, caret)
      setComposerSelection({ start: caret, end: caret })
    })
  }

  function selectMentionCandidate(index = mentionSelectedIndex) {
    if (!mentionTrigger || mentionCandidates.length === 0) return false
    if (index < 0) return false
    const candidate =
      mentionCandidates[
        Math.max(0, Math.min(index, mentionCandidates.length - 1))
      ]
    if (!candidate) return false

    const result = insertMentionIntoDraft(
      { content: channelInput, mentions: channelMentions },
      candidate,
      mentionTrigger.start,
      mentionTrigger.end
    ) as { draft: MentionDraft; caret: number }
    updateChannelDraft(activeChannelKey, result.draft.content)
    setChannelMentions(result.draft.mentions)
    setDismissedMentionTriggerKey('')
    setMentionSelectedIndex(-1)
    focusComposerAt(result.caret)
    return true
  }

  function handleComposerKeyDown(
    event: React.KeyboardEvent<HTMLTextAreaElement>
  ) {
    if (!isMentionMenuOpen) return false

    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setMentionSelectedIndex(index =>
        index < 0 ? 0 : (index + 1) % mentionCandidates.length
      )
      return true
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault()
      setMentionSelectedIndex(index =>
        index < 0
          ? mentionCandidates.length - 1
          : (index - 1 + mentionCandidates.length) % mentionCandidates.length
      )
      return true
    }

    if (event.key === 'Enter' || event.key === 'Tab') {
      if (mentionSelectedIndex < 0) return false
      event.preventDefault()
      return selectMentionCandidate()
    }

    if (event.key === 'Escape') {
      event.preventDefault()
      setDismissedMentionTriggerKey(mentionTriggerKey)
      return true
    }

    return false
  }

  function getRenderableMentions(msg: ChannelMessage) {
    const content = String(msg.content || '')
    const result: ChannelMention[] = []

    if (Array.isArray(msg.mentions) && msg.mentions.length > 0) {
      for (const mention of [...msg.mentions].sort(
        (left, right) => left.start - right.start || left.end - right.end
      )) {
        if (mention.start < 0 || mention.end <= mention.start) continue
        if (mention.start < (result[result.length - 1]?.end || 0)) continue
        if (mention.end > content.length) continue
        if (content.slice(mention.start, mention.end) !== `@${mention.label}`) {
          continue
        }
        result.push(mention)
      }
      return result
    }

    return completeMentionDraftFromTargets(
      { content, mentions: [] },
      allMentionTargets
    ).mentions
  }

  function renderMessageTextContent(msg: ChannelMessage) {
    const content = String(msg.content || '')
    const mentions = getRenderableMentions(msg)
    if (mentions.length === 0) return content

    const parts: React.ReactNode[] = []
    const isOwnMessage =
      normalizeMemberAddress(msg.author) ===
      normalizeMemberAddress(userIdentity?.address)
    let cursor = 0
    mentions.forEach((mention, index) => {
      if (mention.start > cursor) {
        parts.push(content.slice(cursor, mention.start))
      }
      const isSelfMention =
        !isOwnMessage &&
        normalizeMemberAddress(mention.address) ===
          normalizeMemberAddress(userIdentity?.address)
      parts.push(
        <span
          className={isSelfMention ? 'chat-mention self' : 'chat-mention'}
          key={`${mention.address}-${mention.start}-${index}`}
          translate="no"
        >
          {content.slice(mention.start, mention.end)}
        </span>
      )
      cursor = mention.end
    })

    if (cursor < content.length) {
      parts.push(content.slice(cursor))
    }

    return parts
  }

  function isMessageMentioningCurrentUser(msg: ChannelMessage) {
    return messageMentionsAddress(msg, userIdentity?.address)
  }

  const mentionTrigger =
    isComposerComposing || !activeChannel
      ? null
      : getMentionTrigger(
          channelInput,
          composerSelection.start,
          composerSelection.end
        )
  const mentionTriggerKey = mentionTrigger
    ? `${activeChannelKey}:${mentionTrigger.start}:${mentionTrigger.query}`
    : ''
  const mentionQuery = String(mentionTrigger?.query || '').toLowerCase()
  const mentionCandidateNameCounts = mentionTrigger
    ? displayedChannelMembers.reduce((counts, member) => {
        const address = normalizeMemberAddress(member.address)
        if (!address || address === currentUserAddress) return counts
        const presence = presenceByAddress.get(address)
        const displayName = presence?.displayName || member.displayName
        const baseName = getMentionCandidateBaseName(
          displayName,
          member.address
        )
        const key = baseName.toLowerCase()
        counts.set(key, (counts.get(key) || 0) + 1)
        return counts
      }, new Map<string, number>())
    : new Map<string, number>()
  const mentionCandidates: MentionCandidate[] = mentionTrigger
    ? displayedChannelMembers
        .map(member => {
          const address = normalizeMemberAddress(member.address)
          const presence = presenceByAddress.get(address)
          const displayName = presence?.displayName || member.displayName
          const baseName = getMentionCandidateBaseName(
            displayName,
            member.address
          )
          const tag = getMemberDisplayTag(member)
          return {
            address,
            label: formatMentionCandidateLabel({
              name: displayName,
              address: member.address,
              duplicateName:
                (mentionCandidateNameCounts.get(baseName.toLowerCase()) || 0) >
                1,
            }),
            tag,
            avatarSrc: getCachedAvatar(
              member.address,
              presence?.avatar || member.avatar
            ),
            online: onlineMemberAddressSet.has(address),
          }
        })
        .filter(candidate => {
          if (!candidate.address || candidate.address === currentUserAddress) {
            return false
          }
          if (!mentionQuery) return true
          return [candidate.label, candidate.tag || '', candidate.address].some(
            value => value.toLowerCase().includes(mentionQuery)
          )
        })
        .slice(0, 8)
    : []
  const isMentionMenuOpen = Boolean(
    mentionTrigger &&
    mentionCandidates.length > 0 &&
    mentionTriggerKey !== dismissedMentionTriggerKey
  )

  useEffect(() => {
    setMentionSelectedIndex(-1)
  }, [mentionTriggerKey, mentionCandidates.length])

  const mentionMenu = isMentionMenuOpen ? (
    <div
      className="chat-mention-menu ui-glass-surface ui-glass-surface-elevated"
      role="listbox"
      aria-label={t('chat.mentionSuggestions')}
    >
      <span className="chat-mention-menu-title">
        {t('chat.mentionSuggestions')}
      </span>
      <div className="chat-mention-menu-list" role="presentation">
        {mentionCandidates.map((candidate, index) => (
          <button
            type="button"
            className={[
              'chat-mention-option',
              index === mentionSelectedIndex ? 'active' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            key={candidate.address}
            role="option"
            aria-selected={index === mentionSelectedIndex}
            onMouseDown={event => {
              event.preventDefault()
              selectMentionCandidate(index)
            }}
          >
            <img
              className="chat-mention-option-avatar"
              src={candidate.avatarSrc}
              alt=""
            />
            <span className="chat-mention-option-body">
              <span className="chat-mention-option-name" translate="no">
                {candidate.label}
              </span>
              {candidate.tag && (
                <span className="chat-mention-option-meta" translate="no">
                  {candidate.tag}
                </span>
              )}
            </span>
          </button>
        ))}
      </div>
    </div>
  ) : null

  function renderChannelMembers() {
    return (
      <ChannelMemberGrid
        onSelect={setShownUserAddress}
        members={displayedChannelMembers.map(member => {
          const presence = presenceByAddress.get(
            normalizeMemberAddress(member.address)
          )
          const displayName = presence?.displayName || member.displayName
          const avatar = presence?.avatar || member.avatar
          return {
            id: member.address,
            name: formatDisplayName(displayName, member.address),
            tag: getMemberDisplayTag(member),
            avatarSrc: getCachedAvatar(member.address, avatar),
            online: onlineMemberAddressSet.has(
              normalizeMemberAddress(member.address)
            ),
          }
        })}
      />
    )
  }

  function getUserView(address: string) {
    const key = normalizeMemberAddress(address)
    const member = displayedChannelMembers.find(
      item => normalizeMemberAddress(item.address) === key
    )
    return {
      address: member?.address || address,
      name: formatDisplayName(
        member?.displayName || blockedAuthors[key],
        address
      ),
      tag: getMemberDisplayTag(member),
      avatarSrc: getCachedAvatar(
        member?.address || address,
        member?.avatar ||
          (key === currentUserAddress ? userIdentity?.avatar : undefined)
      ),
    }
  }

  const shownUser = shownUserAddress ? getUserView(shownUserAddress) : null

  const isLoadingActiveChannelMessages = Boolean(
    activeChannelKey && activeChannelKey !== syncedChannelMessagesName
  )
  const shouldShowChatRestoring =
    isInviteUser &&
    Boolean(requestedChannelName) &&
    (!activeChannel || isLoadingActiveChannelMessages)
  const chatLayoutClassName = [
    'chat-app-layout',
    isInviteUser ? 'st-chat-layout' : '',
  ]
    .filter(Boolean)
    .join(' ')
  const stActionMenuClassName = isInviteUser ? 'st-chat-action-menu' : undefined
  const inviteLogoImage = inviteLogo ? (
    <img
      className="sidebar-toggle-static-logo-img"
      src={inviteLogo}
      alt=""
      onError={() => {
        if (inviteLogo === inviteFallbackLogo) {
          setHasInviteFallbackLogoError(true)
          return
        }
        setHasInviteLogoError(true)
      }}
    />
  ) : null

  const chatHeaderTitle = activeChannel ? (
    <h2 className="header-title" translate="no">
      {getChannelTitle(activeChannel)}
    </h2>
  ) : (
    <h2 className="header-title">{t('chat.title')}</h2>
  )
  const isVoiceRoomForActiveChannel = Boolean(
    activeVoiceRoomInfo &&
    voiceRoom.room?.channelName === activeVoiceRoomInfo.channelName
  )
  const voiceRemoteParticipantCount = voiceRoom.participants.filter(
    participant => !participant.local
  ).length
  const voiceBannerCount = voiceRoom.joined
    ? voiceRemoteParticipantCount
    : voiceRoom.participants.length
  const shouldShowVoiceBanner =
    !isInviteUser &&
    isVoiceRoomForActiveChannel &&
    (voiceRoom.joined || voiceRoom.participants.length > 0)
  const voiceBannerLabel = voiceRoom.joined
    ? t('chat.voice.bannerJoined', { count: voiceBannerCount })
    : t('chat.voice.bannerActive', { count: voiceBannerCount })

  function handleOpenActiveVoiceRoom() {
    if (!activeVoiceRoomInfo) return
    voiceRoom.openRoom(activeVoiceRoomInfo)
  }

  const channelSearchQuery = channelSearchInput.trim().toLowerCase()
  const sortedChannels = useMemo(
    () =>
      [...channels].sort((a, b) => {
        const mentionUnreadDiff =
          Number(hasUnreadChannelMention(b, channelMentionUnread)) -
          Number(hasUnreadChannelMention(a, channelMentionUnread))
        if (mentionUnreadDiff !== 0) return mentionUnreadDiff

        const unreadDiff =
          Number(hasUnreadChannelMessage(b, channelLastReadAt)) -
          Number(hasUnreadChannelMessage(a, channelLastReadAt))
        if (unreadDiff !== 0) return unreadDiff

        const pinnedDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))
        if (pinnedDiff !== 0) return pinnedDiff

        const activityDiff =
          getChannelActivityTime(b) - getChannelActivityTime(a)
        if (activityDiff !== 0) return activityDiff

        return compareStrings(getChannelTitle(a), getChannelTitle(b))
      }),
    [channelLastReadAt, channelMentionUnread, channels, compareStrings]
  )
  const foldedSplit = useMemo(
    () =>
      splitFoldedChannels(sortedChannels, {
        activeKey: activeChannelKey,
        view: channelListView,
        getKey: getChannelKey,
      }),
    [activeChannelKey, channelListView, sortedChannels]
  )
  const hasFoldedChannels = foldedSplit.folded.length > 0
  useEffect(() => {
    if (channelListView === 'folded' && !hasFoldedChannels) {
      setChannelListView('main')
    }
  }, [channelListView, hasFoldedChannels])
  const showFoldedView =
    channelListView === 'folded' &&
    !channelSearchQuery &&
    foldedSplit.folded.length > 0
  const visibleChannels = channelSearchQuery
    ? sortedChannels
    : showFoldedView
      ? foldedSplit.folded
      : foldedSplit.main
  const showFoldedEntry =
    !channelSearchQuery && !showFoldedView && foldedSplit.folded.length > 0
  const foldedUnread = foldedSplit.folded.some(channel =>
    hasUnreadChannelMessage(channel, channelLastReadAt)
  )
  const foldedMentionUnread = foldedSplit.folded.some(channel =>
    hasUnreadChannelMention(channel, channelMentionUnread)
  )
  const filteredChannels = channelSearchQuery
    ? visibleChannels.filter(channel => {
        const displayName = getChannelTitle(channel)
        return [
          displayName,
          getChannelId(channel),
          getChannelKey(channel),
        ].some(value => value.toLowerCase().includes(channelSearchQuery))
      })
    : visibleChannels

  return (
    <AppShell
      className={chatLayoutClassName}
      defaultHide={isInviteUser}
      openSidebarOnMobile={
        !isInviteUser &&
        !activeChannel &&
        !requestedChannelName &&
        !(
          typeof window !== 'undefined' && getRequestedChannelNameFromLocation()
        )
      }
      hideAccountMenu={isInviteUser}
      languageTheme={isInviteUser ? 'st' : undefined}
      sidebar={({ closeSidebar }) => (
        <>
          <AppTop
            onNavigate={closeSidebar}
            logo={
              inviteLogoImage ? (
                <span className="sidebar-header-logo">{inviteLogoImage}</span>
              ) : undefined
            }
          />

          <div className="chat-channel-search">
            <div className="ui-input-control">
              <Search className="ui-input-icon" size={15} />
              <input
                type="search"
                className="input input-compact"
                placeholder={t('chat.search.placeholder')}
                value={channelSearchInput}
                onChange={e => setChannelSearchInput(e.target.value)}
                aria-label={t('chat.search.placeholder')}
              />
            </div>
          </div>

          <nav className="sidebar-nav">
            {showFoldedView && (
              <ChatFoldedHeader onBack={() => setChannelListView('main')} />
            )}
            {showFoldedEntry && (
              <ChatFoldedEntryItem
                count={foldedSplit.folded.length}
                unread={foldedUnread}
                mentionUnread={foldedMentionUnread}
                onSelect={() => setChannelListView('folded')}
              />
            )}
            {channels.length === 0 ? (
              <div className="sidebar-empty-state">
                <p>{t('chat.empty.noChannels')}</p>
              </div>
            ) : filteredChannels.length === 0 ? (
              showFoldedEntry ? null : (
                <div className="sidebar-empty-state">
                  <p>{t('chat.empty.noMatches')}</p>
                </div>
              )
            ) : (
              filteredChannels.map(channel => (
                <ChatChannelNavItem
                  key={getChannelKey(channel)}
                  active={
                    getChannelKey(activeChannel) === getChannelKey(channel)
                  }
                  pinned={Boolean(channel.pinned)}
                  folded={isChannelFolded(channel)}
                  unread={hasUnreadChannelMessage(channel, channelLastReadAt)}
                  mentionUnread={hasUnreadChannelMention(
                    channel,
                    channelMentionUnread
                  )}
                  mentionPreview={formatChannelMentionPreviewText(
                    channelMentionUnreadPreview[getChannelKey(channel)]
                  )}
                  draft={
                    getChannelKey(channel) === activeChannelKey
                      ? ''
                      : channelDrafts[getChannelKey(channel)]
                  }
                  title={getChannelTitle(channel)}
                  menuClassName={stActionMenuClassName}
                  onSelect={() => {
                    handleOpenChannel(channel)
                    closeSidebar()
                  }}
                  onTogglePin={() => void handleToggleChannelPin(channel)}
                  onToggleFold={() => void handleToggleChannelFold(channel)}
                  onRename={() => setChannelToRename(channel)}
                  onLeave={() => {
                    setChannelToLeave(channel)
                    leaveChannelModal.open()
                  }}
                />
              ))
            )}
          </nav>

          <button
            className="ui-action-dashed create-channel-btn"
            onClick={handleShowOpenChatModal}
          >
            <Plus size={16} />
            {t('chat.joinChat')}
          </button>
        </>
      )}
      headerTitle={chatHeaderTitle}
      sidebarToggleReplacement={
        isInviteUser ? (
          <span className="sidebar-toggle-static-logo" aria-hidden="true">
            {inviteLogoImage ?? <LogoIcon size={18} />}
          </span>
        ) : undefined
      }
      headerRight={
        <div className="header-right-actions">
          {activeChannel && (
            <button
              className="btn btn-icon"
              onClick={() => setShowChannelDetail(true)}
              title={t('chat.channelSettings')}
            >
              <Settings size={16} />
            </button>
          )}
        </div>
      }
    >
      {shouldShowChatRestoring ? (
        <ChatRestoringIndicator />
      ) : activeChannel ? (
        <>
          {shouldShowVoiceBanner && (
            <button
              type="button"
              className="chat-voice-banner"
              onClick={handleOpenActiveVoiceRoom}
              title={t('chat.voice.expand')}
            >
              <span className="chat-voice-banner-icon">
                <PhoneCall size={18} />
              </span>
              <span className="chat-voice-banner-label">
                {voiceBannerLabel}
              </span>
              <ChevronRight size={18} />
            </button>
          )}
          <div
            className="chat-messages"
            ref={channelMessagesRef}
            onScroll={handleChannelMessagesScroll}
          >
            {hasOlderMessages && loadedMessages.length > 0 && (
              <button
                type="button"
                className="btn btn-ghost btn-sm chat-load-older"
                disabled={isLoadingOlder}
                onClick={() => void handleLoadOlderMessages()}
              >
                {isLoadingOlder
                  ? t('chat.history.loading')
                  : t('chat.history.loadOlder')}
              </button>
            )}
            {channelMessages.length === 0 ? (
              <div className="ui-empty-state chat-messages-empty">
                <div className="ui-empty-icon empty-icon">
                  <MessagesSquare size={28} />
                </div>
                <p>{t('chat.empty.noMessages')}</p>
              </div>
            ) : (
              channelMessages.map((msg, index) => {
                if (isChannelMemberJoinedSystemMessage(msg)) {
                  const displayAuthor = getMessageDisplayAuthor(msg)
                  return (
                    <ChatSystemMessageItem
                      key={msg.id || `${msg.author}-${msg.timestamp}`}
                    >
                      {t('chat.system.memberJoined', { name: displayAuthor })}
                    </ChatSystemMessageItem>
                  )
                }

                const isSelf =
                  msg.author?.toLowerCase() ===
                  userIdentity?.address.toLowerCase()
                const presence = presenceByAddress.get(
                  normalizeMemberAddress(msg.author)
                )
                const persistedProfile = persistedProfileByAddress.get(
                  normalizeMemberAddress(msg.author)
                )
                const messageProfile = messageProfileByAddress.get(
                  normalizeMemberAddress(msg.author)
                )
                const isOnline = onlineMemberAddressSet.has(
                  normalizeMemberAddress(msg.author)
                )
                const avatar =
                  presence?.avatar ||
                  persistedProfile?.avatar ||
                  messageProfile?.avatar ||
                  msg.avatar ||
                  (isSelf ? userIdentity.avatar : undefined)
                const displayAuthor = getMessageDisplayAuthor(msg)
                const displayTag = getMessageDisplayTag(msg)
                const previousMessage = channelMessages[index - 1]
                const nextMessage = channelMessages[index + 1]
                const groupedWithPrevious =
                  Boolean(previousMessage) &&
                  !isChannelMemberJoinedSystemMessage(previousMessage) &&
                  isMessageGroupContinuation(previousMessage, msg)
                const groupedWithNext =
                  Boolean(nextMessage) &&
                  !isChannelMemberJoinedSystemMessage(nextMessage) &&
                  isMessageGroupContinuation(msg, nextMessage)

                return (
                  <ChatMessageItem
                    key={msg.id || `${msg.author}-${msg.timestamp}`}
                    variant={isSelf ? 'self' : 'other'}
                    pending={msg.pending}
                    isOnline={isOnline}
                    avatarSrc={getCachedAvatar(msg.author, avatar)}
                    author={displayAuthor}
                    authorTag={displayTag}
                    mentioned={!isSelf && isMessageMentioningCurrentUser(msg)}
                    time={formatMessageTime(msg.timestamp)}
                    groupedWithPrevious={groupedWithPrevious}
                    groupedWithNext={groupedWithNext}
                    onOpenMenu={
                      msg.pending
                        ? undefined
                        : anchor => openMessageMenu(msg, anchor)
                    }
                    onOpenUser={() => setShownUserAddress(msg.author)}
                  >
                    {renderMessageBubble(msg)}
                  </ChatMessageItem>
                )
              })
            )}
            <div ref={channelMessagesEndRef} />
          </div>

          <ChatComposer
            message={channelInput}
            placeholder={
              userIdentity
                ? t('chat.composer.placeholder')
                : t('chat.composer.signInPlaceholder')
            }
            disabled={!userIdentity}
            isSendingMessage={isSendingChannelMessage}
            isPublishingAttachment={isPublishingAttachment}
            attachmentInputRef={attachmentInputRef}
            inputRef={channelComposerInputRef}
            mentionMenu={mentionMenu}
            attachmentMenuClassName={stActionMenuClassName}
            showVoiceRoom={!isInviteUser}
            onMessageChange={handleChannelInputChange}
            onSelectionChange={handleComposerSelectionChange}
            onCompositionChange={setIsComposerComposing}
            onComposerKeyDown={handleComposerKeyDown}
            onSend={handleSendChannelMessage}
            onOpenVoiceRoom={handleOpenActiveVoiceRoom}
            onSelectAttachmentFiles={files => {
              void handleSelectAttachmentFiles(files)
            }}
            onRecordVoiceMessage={handleRecordVoiceMessage}
            voiceRecorder={
              voiceMessageChannelKey &&
              voiceMessageChannelKey === getChannelKey(activeChannel) ? (
                <VoiceMessageRecorder
                  key={voiceMessageChannelKey}
                  interrupted={voiceRoom.joined}
                  onSend={file => handleSelectAttachmentFiles([file])}
                  onError={key => addToast(t(key), 'error')}
                  onClose={() => setVoiceMessageChannelKey('')}
                />
              ) : null
            }
          />
        </>
      ) : (
        <>
          <div className="ui-empty-state chat-welcome">
            <div className="ui-empty-icon ui-empty-icon-lg welcome-icon">
              <MessagesSquare size={36} />
            </div>
            <h2 className="ui-empty-title">{t('chat.select.title')}</h2>
            <p className="ui-empty-desc">{t('chat.select.desc')}</p>
            <OpenSidebarButton label={t('chat.openChannelList')} />
          </div>
        </>
      )}

      {showOpenChannel && (
        <InputModal
          title={t('chat.joinChat')}
          hint={getOpenChatHint}
          placeholder={t('chat.open.placeholder')}
          defaultValue={openChatDefaultValue}
          confirmText={getOpenChatConfirmText}
          selectOnFocus
          validate={getOpenChannelValidationError}
          onGenerateValue={generateChannelId}
          generateValueLabel={t('chat.open.generateId')}
          onConfirm={handleOpenChannelId}
          onClose={() => openChannelModal.close()}
          isLoading={isOpeningChannel}
          loadingText={t('chat.open.opening')}
        />
      )}

      {channelToRename && (
        <InputModal
          title={t('chat.renameChannel')}
          placeholder={t('chat.remark.placeholder')}
          defaultValue={channelToRename.remark || ''}
          confirmText={t('chat.remark.save')}
          onConfirm={handleRenameChannel}
          onClose={() => {
            if (isRenamingChannel) return
            setChannelToRename(null)
          }}
          isLoading={isRenamingChannel}
          loadingText={t('chat.remark.saving')}
          allowEmpty
          validate={value =>
            value.length > 50 ? t('chat.remark.tooLong') : ''
          }
        />
      )}

      {showLeaveChannelConfirm && channelToLeave && (
        <ConfirmModal
          title={t('chat.leaveChannel')}
          message={t('chat.leaveConfirm', {
            channel: getChannelTitle(channelToLeave),
          })}
          confirmText={
            isLeavingChannel ? t('chat.leaving') : t('chat.leaveChannel')
          }
          onConfirm={() =>
            handleLeaveChannel(getChannelKey(channelToLeave), undefined)
          }
          danger
          onClose={() => {
            leaveChannelModal.close()
            setChannelToLeave(null)
          }}
        />
      )}

      {failedAttachment && (
        <ModalOverlay onClose={() => setFailedAttachment(null)}>
          <div className="confirm-modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{t('chat.attachment.noSeedsTitle')}</h3>
              <button
                type="button"
                className="btn btn-icon"
                onClick={() => setFailedAttachment(null)}
                aria-label={t('common.close')}
              >
                <X size={18} />
              </button>
            </div>
            <p>{t('chat.attachment.noSeedsFallback')}</p>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setFailedAttachment(null)}
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => handleRetryAttachmentCheck(failedAttachment)}
                disabled={
                  attachmentDownloadStatus[failedAttachment.cid]?.status ===
                  'checking'
                }
              >
                {attachmentDownloadStatus[failedAttachment.cid]?.status ===
                'checking'
                  ? t('app.checking')
                  : t('chat.attachment.retryCheck')}
              </button>
            </div>
          </div>
        </ModalOverlay>
      )}

      {messageMenu && (
        <MessageMenu
          anchor={messageMenu.anchor}
          ariaLabel={t('chat.message.actions')}
          className={stActionMenuClassName}
          items={[
            {
              key: 'copy',
              label: t('common.copy'),
              icon: <Copy size={16} />,
              onSelect: () =>
                void handleCopyMessage(
                  messageMenu.message,
                  messageMenu.selectedText
                ),
            },
            {
              key: 'forward',
              label: t('chat.message.forward'),
              icon: <Forward size={16} />,
              onSelect: () => setForwardingMessage(messageMenu.message),
            },
          ]}
          onClose={() => setMessageMenu(null)}
        />
      )}

      {forwardingMessage && (
        <ForwardModal
          channels={sortedChannels}
          preview={
            forwardingMessage.attachment
              ? getAttachmentBaseFileName(forwardingMessage.attachment.fileName)
              : forwardingMessage.content
          }
          onForward={channel =>
            handleForwardMessage(forwardingMessage, channel)
          }
          onClose={() => setForwardingMessage(null)}
        />
      )}

      {shownUser && (
        <ChatUserModal
          key={shownUser.address}
          user={shownUser}
          isSelf={
            normalizeMemberAddress(shownUser.address) === currentUserAddress
          }
          blocked={isBlockedAuthor(blockedAuthors, shownUser.address)}
          channel={getChannelId(activeChannel)}
          messages={loadedMessages.filter(
            message =>
              !isChannelMemberJoinedSystemMessage(message) &&
              normalizeMemberAddress(message.author) ===
                normalizeMemberAddress(shownUser.address)
          )}
          onBlockedChange={blocked =>
            handleBlockedChange(shownUser.address, shownUser.name, blocked)
          }
          onClose={() => setShownUserAddress('')}
        />
      )}

      {previewItem && (
        <FilePreviewOverlay
          item={previewItem}
          isBackendReady={isBackendReady}
          getFileDownloadUrl={fileApi.getFileDownloadUrl}
          onSaveAs={handleSavePreviewItem}
          onClose={() => setPreviewItem(null)}
        />
      )}

      {showChannelDetail && activeChannel && (
        <div
          className="channel-detail-overlay"
          onClick={() => setShowChannelDetail(false)}
        >
          <div
            className="channel-detail-drawer"
            onClick={e => e.stopPropagation()}
          >
            <div className="channel-detail-header">
              <h3>{t('chat.details.title')}</h3>
              <button
                className="btn btn-icon"
                onClick={() => setShowChannelDetail(false)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="channel-detail-body">
              <div className="channel-detail-section channel-members-section">
                <div className="channel-detail-label">
                  <span>
                    {t('chat.details.members', {
                      count: displayedChannelMembers.length,
                    })}
                  </span>
                </div>
                {renderChannelMembers()}
              </div>

              {Object.keys(blockedAuthors).length > 0 && (
                <div className="channel-detail-section channel-members-section">
                  <div className="channel-detail-label">
                    <span>{t('chat.user.blockedList')}</span>
                  </div>
                  <ChannelMemberGrid
                    members={Object.keys(blockedAuthors).map(address => {
                      const { name, tag, avatarSrc } = getUserView(address)
                      return { id: address, name, tag, avatarSrc }
                    })}
                    onSelect={setShownUserAddress}
                  />
                </div>
              )}

              {inviteTicketUrl && (
                <div className="channel-detail-section">
                  <a
                    className="btn btn-primary btn-block"
                    href={inviteTicketUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <ExternalLink size={16} />
                    {t('chat.ticket.create')}
                  </a>
                </div>
              )}

              {!isInviteUser && (
                <div className="channel-detail-section">
                  <label className="setting-switch">
                    <span>{t('chat.details.showAddressSuffix')}</span>
                    <input
                      type="checkbox"
                      checked={showAddressSuffix}
                      onChange={e => setShowAddressSuffix(e.target.checked)}
                    />
                  </label>
                </div>
              )}

              {!isInviteUser && (
                <div className="channel-detail-section">
                  <div className="channel-detail-label">
                    <Hash size={14} />
                    <span>{t('chat.details.channelId')}</span>
                  </div>
                  <div
                    className="ui-meta-box channel-detail-value channel-detail-mono"
                    translate="no"
                  >
                    {getChannelId(activeChannel)}
                  </div>
                  {activeChannel?.public && (
                    <p className="channel-detail-public-notice">
                      {t('chat.details.publicNotice')}
                    </p>
                  )}
                  <div className="channel-detail-copy-actions">
                    <CopyButton
                      text={getChannelId(activeChannel)}
                      label={t('chat.details.copyId')}
                      className="btn btn-secondary"
                    />
                    <CopyButton
                      text={channelShareLink.url}
                      label={t('chat.details.copyLink')}
                      className="btn btn-secondary"
                    />
                  </div>
                  {channelShareLink.includesNode && (
                    <p className="channel-detail-public-notice">
                      {t('chat.details.linkIncludesNode')}
                    </p>
                  )}
                </div>
              )}

              {!isInviteUser && (
                <div className="channel-detail-section">
                  <div className="channel-detail-label">
                    <Edit2 size={14} />
                    <span>{t('chat.remark.placeholder')}</span>
                  </div>
                  <input
                    type="text"
                    className="input input-compact"
                    placeholder={t('chat.remark.placeholder')}
                    value={remarkInput}
                    onChange={e => setRemarkInput(e.target.value)}
                    onFocus={() => setRemarkInput(activeChannel.remark || '')}
                    onBlur={() => handleSetRemark()}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.currentTarget.blur()
                      }
                    }}
                    maxLength={50}
                  />
                </div>
              )}

              <div className="channel-detail-section">
                <div className="channel-detail-label">
                  <Calendar size={14} />
                  <span>{t('chat.channel.createdAt')}</span>
                </div>
                <div className="ui-meta-box channel-detail-value">
                  {activeChannel.createdAt
                    ? formatDate(activeChannel.createdAt)
                    : '-'}
                </div>
              </div>
            </div>

            {!isInviteUser && (
              <div className="channel-detail-footer">
                <button
                  className="btn btn-secondary btn-block"
                  onClick={() => {
                    setShowChannelDetail(false)
                    setChannelToLeave(activeChannel)
                    leaveChannelModal.open()
                  }}
                >
                  {t('chat.leaveChannel')}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </AppShell>
  )
}

function ChatPage() {
  const node = useRequireNode()
  const signedIn = useRequireLogin(node === 'ready')
  if (node === 'checking') return <NodeCheckPending />
  return node === 'ready' && signedIn ? <ChatPageContent /> : null
}

export default ChatPage
