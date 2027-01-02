import './src/polyfills/eventTarget'
import { useBackgroundService } from './src/mobileCore/backgroundService'
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  Share,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import * as Clipboard from 'expo-clipboard'
import * as DocumentPicker from 'expo-document-picker'
import * as ImagePicker from 'expo-image-picker'
import * as FileSystem from 'expo-file-system/legacy'
import type { VoiceRecording } from './src/features/chat/voiceRecordingSession'
import * as IntentLauncher from 'expo-intent-launcher'
import * as Sharing from 'expo-sharing'
import * as SplashScreen from 'expo-splash-screen'
import { saveFileToDirectory } from './src/files/nativeFileExport'
import {
  getSourceArchiveUri,
  SOURCE_FILE_NAME,
} from './src/files/sourceArchive'
import b4a from 'b4a'
import {
  Check,
  ChevronLeft,
  Compass,
  HardDrive,
  ListChecks,
  MessageCircle,
  UserRound,
  Users,
  X,
} from 'lucide-react-native'
import { FilesScreen } from './src/features/files/FilesScreen'
import { FolderReceiveCard } from './src/features/files/FolderReceiveCard'
import { useFolderFiles } from './src/features/files/useFolderFiles'
import type { JoinedChannel } from './src/features/chat/conversationModel'
import { ContactsScreen } from './src/features/chat/ContactsScreen'
import { DiscoverScreen } from './src/features/discover/DiscoverScreen'
import { FilePreview } from './src/features/files/FilePreview'
import { canPreviewFile, getMimeType } from './src/features/files/previewModel'
import {
  getFolderShareState,
  normalizeFileDisplayPath,
  parseFileDisplayPath,
  type FileFolder,
} from './src/features/files/filesModel'
import {
  CONNECT_PATH,
  LOGIN_PATH,
  getRootBackAction,
  getRootTabFromPathname,
  getRootTabPath,
  getTabPressAction,
  isConnectPath,
  isLoginPath,
  type RootTab,
} from './src/navigation/rootNavigation'
import { NodeScreen } from './src/features/node/NodeScreen'
import { LoginScreen } from './src/features/node/LoginScreen'
import {
  ConnectScreen,
  formatNodeHost,
} from './src/features/node/ConnectScreen'
import { MeScreen } from './src/features/node/MeScreen'
import { AboutMostBox } from './src/features/node/AboutMostBox'
import { ProfileScreen } from './src/features/node/ProfileScreen'
import { TransfersScreen } from './src/features/transfers/TransfersScreen'
import {
  getTransferRuntimePolicy,
  getTransferRuntimeStatus,
  type TransferRuntimePlatform,
} from './src/features/transfers/transferModel'
import { ChatScreen } from './src/features/chat/ChatScreen'
import { useChatNotificationPreference } from './src/features/chat/useChatNotificationPreference'
import { formatAttachmentSize } from './src/features/chat/attachmentModel'
import type { ChatAttachment } from './src/chat/chatProtocol'
import {
  I18nProvider,
  LOCALES,
  localeNames,
  useI18n,
  type MessageKey,
} from './src/i18n'
import { createMostBoxCore } from './src/mobileCore/createMostBoxCore'
import { AppSafeAreaProvider } from './src/ui/AppSafeAreaProvider'
import {
  darkTheme,
  lightTheme,
  ThemeProvider,
  type MostBoxTheme,
  useMostBoxTheme,
} from './src/ui/theme'
import {
  buildMostLink,
  mayBeFolderCid,
  parseIncomingMostLink,
  parseMostLink,
  type IncomingMostLink,
} from './src/mobileCore/protocol'
import {
  QuickSendScreen,
  type QuickSendSource,
} from './src/features/send/QuickSendScreen'
import { GamesScreen } from './src/features/games/GamesScreen'
import {
  inspectReceiveLink,
  toReceivedIntent,
} from './src/mobileCore/receiveFlow'
import {
  buildWebShareLink,
  extractReceiveLink,
} from './src/mobileCore/shareLink'
import {
  getFriendlyCoreError,
  getFriendlyRemoteConnectionError,
  getMostLinkErrorMessage,
  usesAccessibilityLayout,
} from './src/ui/presentation'
import {
  BottomSheetCard,
  IconButton,
  MostButton,
  MostTextInput,
} from './src/ui/components'
import {
  FeedbackModalHost,
  FeedbackProvider,
  useFeedback,
} from './src/ui/feedback'
import { PrivacyConsentGate } from './src/privacy/PrivacyConsentGate'
import {
  ACCOUNT_DELETION_URL,
  PRIVACY_URL,
  SUPPORT_URL,
  TERMS_URL,
} from './src/privacy/legalUrls'
import { buildFeedbackReport } from './src/support/feedbackMail'
import { useMailText } from './src/support/useMailText'
import appConfig from './app.json'
import { PRODUCT_PROFILE } from './src/product/productProfile'
import type { DocumentPickerAsset } from 'expo-document-picker'
import type {
  FolderFile,
  MobileCoreSnapshot,
  MobileHolding,
  MobileTransfer,
  MostBoxMobileClient,
  QuickSendItem,
} from './src/mobileCore/types'

const DEV_CID_MAX_BYTES = 20 * 1024 * 1024
// Names listed when folder files could not be downloaded.
const UNAVAILABLE_FILES_SHOWN = 10
const FOLDER_SHARE_ERRORS: Record<string, MessageKey | undefined> = {
  FOLDER_EMPTY: 'files.folder.shareEmpty',
  FOLDER_FILES_MISSING: 'files.folder.shareNotHeld',
  FOLDER_ALREADY_LISTED: 'files.folder.shareAlreadyListed',
  FILE_NAME_CONFLICT: 'files.error.nameConflict',
}
const TAB_LABEL_KEYS: Record<RootTab, MessageKey> = {
  files: 'nav.contacts',
  explore: 'nav.discover',
  chat: 'nav.wechat',
  node: 'nav.me',
}

function isChatDetailRoute() {
  return (
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    window.location.pathname === '/chat' &&
    Boolean(window.location.hash)
  )
}

function getInitialRootTab(fallback: RootTab) {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return fallback
  return getRootTabFromPathname(
    window.location.pathname,
    fallback,
    PRODUCT_PROFILE.features.chat
  )
}

function updateWebRoute(
  path: string,
  replace = false,
  state: Record<string, unknown> = {}
) {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return
  const method = replace ? 'replaceState' : 'pushState'
  window.history[method](state, '', path)
  window.dispatchEvent(new Event('most-route-change'))
}

function updateRootTabRoute(tab: RootTab, replace = false) {
  updateWebRoute(getRootTabPath(tab), replace)
}

function getWebNodeView(pathname: string) {
  if (isLoginPath(pathname)) return 'login'
  if (pathname === '/transfer') return 'transfers'
  if (isConnectPath(pathname)) return 'status'
  return null
}

function getWebPath() {
  return Platform.OS === 'web' && typeof window !== 'undefined'
    ? window.location.pathname
    : ''
}

async function readDevCidBytes(file: DocumentPickerAsset) {
  const size = file.size || 0
  if (size > DEV_CID_MAX_BYTES) return undefined

  if (Platform.OS === 'web' && file.file) {
    return new Uint8Array(await file.file.arrayBuffer())
  }

  const base64 = await FileSystem.readAsStringAsync(file.uri, {
    encoding: FileSystem.EncodingType.Base64,
  })

  return b4a.from(base64, 'base64')
}

type SaveSource = {
  filePath: string
  mimeType: string
  holding: MobileHolding
}

function getCoreStoragePath() {
  const baseUri =
    FileSystem.documentDirectory || FileSystem.cacheDirectory || ''
  const storageUri = `${baseUri.replace(/\/$/, '')}/mostbox-core`
  if (storageUri.startsWith('file://')) {
    return decodeURIComponent(storageUri.slice('file://'.length))
  }
  return storageUri
}

function toFileUri(filePath: string) {
  const value = filePath.trim()
  if (
    value.startsWith('file://') ||
    value.startsWith('content://') ||
    value.startsWith('blob:') ||
    value.startsWith('data:') ||
    value.startsWith('https://') ||
    value.startsWith('http://')
  ) {
    return value
  }
  const normalized = value.replace(/\\/g, '/')
  const encoded = normalized
    .split('/')
    .map(part => encodeURIComponent(part))
    .join('/')
  return `file://${encoded.startsWith('/') ? encoded : `/${encoded}`}`
}

function getSafeSaveFileName(fileName: string, cid: string) {
  const safeName = fileName
    .trim()
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
  return safeName || `${cid}.bin`
}

function shortCid(cid: string) {
  if (cid.length <= 34) return cid
  return `${cid.slice(0, 20)}...${cid.slice(-10)}`
}

function triggerWebFile(fileUri: string, fileName: string, open = false) {
  if (typeof document === 'undefined') {
    throw new Error('Browser file actions are unavailable')
  }
  const link = document.createElement('a')
  link.href = fileUri
  if (open) {
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
  } else {
    link.download = fileName
  }
  document.body.appendChild(link)
  link.click()
  link.remove()
  if (fileUri.startsWith('blob:')) {
    setTimeout(() => URL.revokeObjectURL(fileUri), open ? 60_000 : 1_000)
  }
}

// 原生开屏（见 app.json 的 expo-splash-screen 配置）保持到 React 首帧完成布局，
// 避免 JS 启动期间露出空白的原生窗口。
void SplashScreen.preventAutoHideAsync().catch(() => {})
SplashScreen.setOptions({ duration: 250, fade: true })

const rootLayoutStyle = { flex: 1 }

export default function App() {
  const hideSplashScreen = useCallback(() => {
    void SplashScreen.hideAsync()
  }, [])

  return (
    <View style={rootLayoutStyle} onLayout={hideSplashScreen}>
      <ThemeProvider>
        <I18nProvider>
          <FeedbackProvider>
            <PrivacyConsentGate>
              <MostBoxApp />
            </PrivacyConsentGate>
          </FeedbackProvider>
        </I18nProvider>
      </ThemeProvider>
    </View>
  )
}

function MostBoxApp() {
  const { locale, setLocale, t } = useI18n()
  const { alert, toast } = useFeedback()
  const mailText = useMailText()
  const [signingOut, setSigningOut] = useState(false)
  const confirmSignOut = () => {
    alert(
      t('node.account.signOutConfirmTitle'),
      t('node.account.signOutConfirmBody'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('node.account.signOut'),
          style: 'destructive',
          onPress: () => {
            const client = coreRef.current
            if (!client) return
            setSigningOut(true)
            void client
              .signOut()
              // Back on Me, now with a new guest.
              .then(() => setProfileOpen(false))
              .catch(error =>
                toast(getFriendlyRemoteConnectionError(error, locale), 'error')
              )
              .finally(() => setSigningOut(false))
          },
        },
      ]
    )
  }
  const theme = useMostBoxTheme()
  const styles = appStyles[theme.mode]
  const { fontScale } = useWindowDimensions()
  const accessibilityLayout = usesAccessibilityLayout(fontScale)
  const coreRef = useRef<MostBoxMobileClient | null>(null)
  const copyResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [snapshot, setSnapshot] = useState<MobileCoreSnapshot | null>(null)
  const [startupComplete, setStartupComplete] = useState(false)
  const [appVisibility, setAppVisibility] = useState<
    'active' | 'background' | 'inactive'
  >('active')
  const defaultRootTab = PRODUCT_PROFILE.features.chat ? 'chat' : 'files'
  const [activeTab, setActiveTab] = useState<RootTab>(() =>
    getInitialRootTab(defaultRootTab)
  )
  const [chatDetailRoute, setChatDetailRoute] = useState(isChatDetailRoute)
  const [discoverRoute, setDiscoverRoute] = useState<'home' | 'send' | 'games'>(
    'home'
  )
  const [joinedChannels, setJoinedChannels] = useState<JoinedChannel[]>([])
  const [filesView, setFilesView] = useState<'contacts' | 'library'>(
    PRODUCT_PROFILE.features.chat ? 'contacts' : 'library'
  )
  const [joinChannelRequest, setJoinChannelRequest] = useState(0)
  const [chatUnread, setChatUnread] = useState(0)
  const chatNotifications = useChatNotificationPreference()
  const [nodeView, setNodeView] = useState<
    'me' | 'status' | 'login' | 'transfers'
  >(
    () =>
      (Platform.OS === 'web' && typeof window !== 'undefined'
        ? getWebNodeView(window.location.pathname)
        : null) || 'me'
  )
  // Native: the page that opened the sign-in page; the web keeps its address
  // in returnPathRef.
  const loginReturnRef = useRef<{ tab: RootTab; nodeView: typeof nodeView }>({
    tab: 'node',
    nodeView: 'me',
  })
  const [webPath, setWebPath] = useState(getWebPath)
  // Main-app address to open again after the web connect/sign-in pages.
  const returnPathRef = useRef('')
  const [openChannelRequest, setOpenChannelRequest] = useState<{
    channel: string
    token: number
  } | null>(null)
  const [publishing, setPublishing] = useState(false)
  const [sharingFolderPath, setSharingFolderPath] = useState<string | null>(
    null
  )
  const [exportingCid, setExportingCid] = useState<string | null>(null)
  const [previewHolding, setPreviewHolding] = useState<MobileHolding | null>(
    null
  )
  const previewSourceRef = useRef<(SaveSource & { fileUri: string }) | null>(
    null
  )
  const previewCidRef = useRef('')
  const [deletingCid, setDeletingCid] = useState<string | null>(null)
  const [copiedCid, setCopiedCid] = useState<string | null>(null)
  const [holdingDetailRequest, setHoldingDetailRequest] = useState<{
    cid: string
    token: number
  } | null>(null)
  const [downloadModalOpen, setDownloadModalOpen] = useState(false)
  const [languageModalOpen, setLanguageModalOpen] = useState(false)
  const [aboutOpen, setAboutOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [downloadLinkInput, setDownloadLinkInput] = useState('')
  const [downloadIntent, setDownloadIntent] = useState<IncomingMostLink | null>(
    null
  )
  const [downloadLinkError, setDownloadLinkError] = useState('')
  const [downloadingCid, setDownloadingCid] = useState<string | null>(null)
  const [openDownloadAfterComplete, setOpenDownloadAfterComplete] =
    useState(false)
  const [retryingTransferId, setRetryingTransferId] = useState<string | null>(
    null
  )
  const [cancellingTransferCid, setCancellingTransferCid] = useState<
    string | null
  >(null)
  const [reselectTokens, setReselectTokens] = useState<Record<RootTab, number>>(
    { files: 0, explore: 0, chat: 0, node: 0 }
  )

  if (!coreRef.current) {
    coreRef.current = createMostBoxCore({ storagePath: getCoreStoragePath() })
  }
  const core = coreRef.current
  const currentSnapshot = snapshot ?? core.getSnapshot()
  const nodeStatus = currentSnapshot.node.status
  const isNodeOnline = nodeStatus === 'ready'
  const isRemote = currentSnapshot.node.mode === 'remote'
  const isGuest = currentSnapshot.node.guest === true
  const isReady =
    isNodeOnline && (!isRemote || currentSnapshot.node.authenticated === true)
  const { state: folderState, retry: retryFolderFiles } = useFolderFiles(
    core,
    (isRemote ? currentSnapshot.node.authenticated === true : isNodeOnline) &&
      downloadIntent &&
      mayBeFolderCid(downloadIntent.cid)
      ? downloadIntent.link
      : ''
  )
  const isCoreBusy = nodeStatus === 'starting' || nodeStatus === 'stopping'
  // 曾经连上的远程节点掉线重连时保留主界面，避免用 onboarding 盖住聊天上下文
  const wasReadyRef = useRef(false)
  if (isReady) wasReadyRef.current = true
  const isReconnecting =
    wasReadyRef.current &&
    isRemote &&
    nodeStatus === 'starting' &&
    Boolean(currentSnapshot.node.error)
  const backgroundService = useBackgroundService()
  const transferRuntimePolicy = getTransferRuntimePolicy({
    platform: (Platform.OS === 'android' ||
    Platform.OS === 'ios' ||
    Platform.OS === 'web' ||
    Platform.OS === 'windows' ||
    Platform.OS === 'macos'
      ? Platform.OS
      : 'unknown') as TransferRuntimePlatform,
    backgroundSeedingEnabled: PRODUCT_PROFILE.features.backgroundSeeding,
    // Claim background support only while the native service is running.
    hasNativeForegroundService: backgroundService.running,
    nodeMode: currentSnapshot.node.mode,
    nodeReady: isReady,
  })
  const transferRuntimeStatus = getTransferRuntimeStatus(
    currentSnapshot.transfers,
    appVisibility,
    transferRuntimePolicy
  )
  useEffect(() => {
    const unsubscribe = core.subscribe(setSnapshot)
    void core
      .start()
      .catch(error => console.warn('MostBox node startup failed', error))
      .finally(() => setStartupComplete(true))

    return () => {
      unsubscribe()
      if (copyResetTimerRef.current) clearTimeout(copyResetTimerRef.current)
      void core.stop()
    }
  }, [core])

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return
    const onRouteChange = () => {
      const nextTab = getRootTabFromPathname(
        window.location.pathname,
        defaultRootTab,
        PRODUCT_PROFILE.features.chat
      )
      setActiveTab(nextTab)
      setNodeView(
        current =>
          getWebNodeView(window.location.pathname) ||
          (current === 'me' ? current : 'me')
      )
      setWebPath(getWebPath())
      setDiscoverRoute('home')
      setChatDetailRoute(isChatDetailRoute())
    }
    window.addEventListener('popstate', onRouteChange)
    window.addEventListener('most-route-change', onRouteChange)
    if (
      (window.location.pathname !== '/chat' ||
        !PRODUCT_PROFILE.features.chat) &&
      window.location.pathname !== '/file' &&
      window.location.pathname !== '/transfer' &&
      window.location.pathname !== '/explore' &&
      window.location.pathname !== '/me' &&
      !isConnectPath(window.location.pathname) &&
      !isLoginPath(window.location.pathname)
    ) {
      updateRootTabRoute(defaultRootTab, true)
    }
    return () => {
      window.removeEventListener('popstate', onRouteChange)
      window.removeEventListener('most-route-change', onRouteChange)
    }
  }, [defaultRootTab])

  // Web: connect first (/connect/), then sign in (/login/), then the app.
  const webGate: 'connect' | 'login' | null =
    Platform.OS !== 'web' || !startupComplete || isReady || isReconnecting
      ? null
      : isNodeOnline && !isConnectPath(webPath)
        ? 'login'
        : 'connect'

  const leaveWebGate = () => {
    const next = returnPathRef.current || getRootTabPath(defaultRootTab)
    returnPathRef.current = ''
    updateWebRoute(next, true)
  }

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return
    const { pathname, hash } = window.location
    if (webGate) {
      if (!isConnectPath(pathname) && !isLoginPath(pathname))
        returnPathRef.current = pathname + hash
      if (webGate === 'login' && !isLoginPath(pathname))
        updateWebRoute(LOGIN_PATH, true)
      if (webGate === 'connect' && !isConnectPath(pathname))
        updateWebRoute(CONNECT_PATH, true)
    } else if (isReady && !isGuest && isLoginPath(pathname)) {
      leaveWebGate()
    }
  }, [webGate, isReady, isGuest, webPath])

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      setAppVisibility(
        state === 'active'
          ? 'active'
          : state === 'background'
            ? 'background'
            : 'inactive'
      )
      if (state === 'active') {
        void core
          .start()
          .catch(error => console.warn('MostBox node startup failed', error))
      }
    })
    return () => subscription.remove()
  }, [core])

  const openDownloadIntent = useCallback(
    (incoming: IncomingMostLink, openAfterComplete = false) => {
      const intent = toReceivedIntent(incoming)
      setDownloadModalOpen(true)
      setDownloadLinkInput(intent.link)
      setDownloadIntent(intent)
      setDownloadLinkError('')
      setOpenDownloadAfterComplete(openAfterComplete)
    },
    []
  )

  const handleIncomingUrl = useEffectEvent((url: string) => {
    try {
      const intent = parseIncomingMostLink(url)
      if (intent) openDownloadIntent(intent)
    } catch (error) {
      alert(t('app.link.invalidTitle'), getMostLinkErrorMessage(error, locale))
    }
  })

  useEffect(() => {
    let active = true
    const subscription = Linking.addEventListener('url', event => {
      handleIncomingUrl(event.url)
    })

    void Linking.getInitialURL()
      .then(url => {
        if (active && url) handleIncomingUrl(url)
      })
      .catch(() => {})

    return () => {
      active = false
      subscription.remove()
    }
  }, [openDownloadIntent])

  const guardReady = () => {
    if (isReady) return true
    if (isNodeOnline && isRemote) {
      alert(t('node.account.title'), t('node.account.required'))
      return false
    }
    alert(t('app.core.notReadyTitle'), t('app.core.notReadyBody'))
    return false
  }

  const changeTab = (nextTab: RootTab) => {
    const action = getTabPressAction(activeTab, nextTab)
    if (action === 'scrollTop') {
      setReselectTokens(current => ({
        ...current,
        [nextTab]: current[nextTab] + 1,
      }))
      return
    }
    if (nextTab !== 'explore') setDiscoverRoute('home')
    if (nextTab === 'files')
      setFilesView(PRODUCT_PROFILE.features.chat ? 'contacts' : 'library')
    if (nextTab === 'node') setNodeView('me')
    updateRootTabRoute(nextTab)
    setActiveTab(nextTab)
  }

  const openFileLibrary = () => {
    setFilesView('library')
    updateRootTabRoute('files')
    setActiveTab('files')
  }

  const openTransfers = () => {
    setNodeView('transfers')
    setActiveTab('node')
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.history.pushState({}, '', '/transfer')
      window.dispatchEvent(new Event('most-route-change'))
    }
  }

  const closeTransfers = () => {
    setNodeView('me')
    updateRootTabRoute('node')
  }

  const openNodeStatus = () => {
    setNodeView('status')
    updateWebRoute(CONNECT_PATH)
    setActiveTab('node')
  }

  const closeNodeStatus = () => {
    setNodeView('me')
    updateRootTabRoute('node')
  }

  const openLogin = () => {
    if (Platform.OS === 'web') {
      const { pathname, hash } = window.location
      if (!isLoginPath(pathname) && !isConnectPath(pathname))
        returnPathRef.current = pathname + hash
      updateWebRoute(LOGIN_PATH)
      return
    }
    if (activeTab !== 'node' || nodeView !== 'login')
      loginReturnRef.current = { tab: activeTab, nodeView }
    setNodeView('login')
    setActiveTab('node')
  }

  // Back to where signing in was asked for.
  const closeLogin = () => {
    if (Platform.OS === 'web') {
      leaveWebGate()
      return
    }
    setNodeView(loginReturnRef.current.nodeView)
    setActiveTab(loginReturnRef.current.tab)
  }

  const openContactChannel = (channel: string) => {
    setOpenChannelRequest({ channel, token: Date.now() })
    setChatDetailRoute(true)
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.history.pushState({}, '', `/chat#${encodeURIComponent(channel)}`)
      window.dispatchEvent(new Event('most-route-change'))
    }
    setActiveTab('chat')
  }

  const markCopied = (cid: string) => {
    setCopiedCid(cid)
    if (copyResetTimerRef.current) clearTimeout(copyResetTimerRef.current)
    copyResetTimerRef.current = setTimeout(() => {
      setCopiedCid(null)
      copyResetTimerRef.current = null
    }, 1600)
  }

  const showHoldingDetails = (holding: MobileHolding) => {
    openFileLibrary()
    setHoldingDetailRequest({ cid: holding.cid, token: Date.now() })
  }

  const showHoldingDetailsByCid = (cid: string) => {
    const holding = core.getSnapshot().holdings.find(item => item.cid === cid)
    if (holding) showHoldingDetails(holding)
  }

  // 对方可能没装 App，所以发网页链接；链接单独一行，便于聊天软件识别。
  const shareMostLink = async (link: string) => {
    try {
      const { cid, fileName } = parseMostLink(link)
      const webLink = buildWebShareLink(link)
      await Share.share({
        message:
          fileName === cid
            ? webLink
            : t('app.share.message', { fileName, link: webLink }),
      })
    } catch (error) {
      alert(
        t('app.file.shareFailedTitle'),
        error instanceof Error ? error.message : t('app.file.shareFailedBody')
      )
    }
  }

  const handleStartCore = async () => {
    try {
      await core.start()
    } catch (error) {
      toast(getFriendlyCoreError(error, locale), 'error')
    }
  }

  // Quick send (docs/protocol/v2/chat.md §8.4): a held file opens as usual;
  // one not held goes through the usual receive flow, so the store build's
  // .1 rule and the CID check apply.
  const handleReceiveQuickSendFile = async (item: QuickSendItem) => {
    if (!item.cid || !guardReady()) return
    try {
      await core.downloadLink({
        link: buildMostLink(item.cid, item.fileName || item.cid),
      })
    } catch (error) {
      toast(getFriendlyCoreError(error, locale), 'error')
    }
  }

  const pickQuickSendFile = async (
    source: QuickSendSource,
    onPicked: (fileName: string) => void
  ) => {
    const result = await publishPickedFile('', source, onPicked)
    if (!result) return null
    return result.transfer.cid || parseMostLink(result.link).cid
  }

  const publishPickedFile = async (
    targetPath = '',
    source: 'file' | 'photos' | 'camera' = 'file',
    onPicked?: (fileName: string) => void
  ) => {
    if (!guardReady()) return

    setPublishing(true)
    try {
      let file: DocumentPickerAsset | undefined
      if (source === 'file') {
        const result = await DocumentPicker.getDocumentAsync({
          copyToCacheDirectory: true,
          multiple: false,
          type: '*/*',
        })
        if (result.canceled) return null
        file = result.assets[0]
      } else {
        if (source === 'camera') {
          const permission = await ImagePicker.requestCameraPermissionsAsync()
          if (!permission.granted) {
            alert(
              t('chat.cameraPermissionTitle'),
              t('chat.cameraPermissionBody')
            )
            return null
          }
        }
        const options: ImagePicker.ImagePickerOptions = {
          mediaTypes: ['images'],
          allowsEditing: false,
          quality: 1,
          exif: false,
          // iPhone photos are HEIC, which many Android phones and browsers
          // cannot show: iOS hands them over as JPEG instead.
          preferredAssetRepresentationMode:
            ImagePicker.UIImagePickerPreferredAssetRepresentationMode
              .Compatible,
        }
        const result =
          source === 'camera'
            ? await ImagePicker.launchCameraAsync(options)
            : await ImagePicker.launchImageLibraryAsync(options)
        if (result.canceled || !result.assets[0]) return null
        const asset = result.assets[0]
        const uriName = asset.uri.split('/').pop()?.split('?')[0] || ''
        file = {
          uri: asset.uri,
          name:
            asset.fileName ||
            asset.file?.name ||
            uriName ||
            `photo-${Date.now()}.jpg`,
          size: asset.fileSize,
          lastModified: asset.file?.lastModified || Date.now(),
          mimeType:
            asset.mimeType ||
            asset.file?.type ||
            getMimeType(asset.fileName || uriName),
          file: asset.file,
        }
      }
      if (!file) return null
      onPicked?.(file.name)
      const result = await publishFileAsset(file, targetPath)
      // The pickers copy the file into the app cache; the node has its own.
      if (
        Platform.OS !== 'web' &&
        FileSystem.cacheDirectory &&
        file.uri.startsWith(FileSystem.cacheDirectory)
      ) {
        await FileSystem.deleteAsync(file.uri, { idempotent: true }).catch(
          () => {}
        )
      }
      return result
    } finally {
      setPublishing(false)
    }
  }

  const publishFileAsset = async (
    file: DocumentPickerAsset,
    targetPath = ''
  ) => {
    const normalizedTargetPath = normalizeFileDisplayPath(targetPath)
    const publishName = normalizedTargetPath
      ? `${normalizedTargetPath}/${file.name}`
      : file.name

    const transfer = await core.publishFile({
      uri: file.uri,
      name: publishName,
      size: file.size || 0,
      mimeType: file.mimeType,
      contentBytes: await readDevCidBytes(file),
      webFile: file.file,
    })

    if (!transfer.link) throw new Error(t('app.file.linkMissing'))
    return {
      file: { ...file, name: parseMostLink(transfer.link).fileName },
      link: transfer.link,
      transfer,
    }
  }

  const handlePublishFile = async (targetPath = '') => {
    try {
      const result = await publishPickedFile(targetPath)
      if (!result) return
      await Clipboard.setStringAsync(buildWebShareLink(result.link))
      const publishedCid = result.transfer.cid || parseMostLink(result.link).cid
      toast(
        t(
          isRemote
            ? 'app.publish.remoteCompleteBody'
            : 'app.publish.completeBody'
        ),
        'success',
        [
          {
            label: t('app.publish.view'),
            onPress: () => showHoldingDetailsByCid(publishedCid),
          },
          {
            label: t('common.share'),
            onPress: () => void shareMostLink(result.link),
          },
        ]
      )
    } catch (error) {
      alert(
        t('app.publish.failedTitle'),
        error instanceof Error ? error.message : t('app.publish.failedBody')
      )
    }
  }

  const handlePublishChatAttachment = async (
    source: 'file' | 'photos' | 'camera' = 'file'
  ): Promise<ChatAttachment | null> => {
    const result = await publishPickedFile('', source)
    if (!result) return null
    const cid = result.transfer.cid || parseMostLink(result.link).cid
    const mimeType = result.file.mimeType || undefined
    return {
      kind: mimeType?.startsWith('image/') ? 'image' : 'file',
      cid,
      fileName: result.file.name,
      link: result.link,
      ...(mimeType ? { mimeType } : {}),
      ...(typeof result.file.size === 'number'
        ? { size: result.file.size }
        : {}),
    }
  }

  const handlePublishVoiceMessage = async (
    recording: VoiceRecording
  ): Promise<ChatAttachment> => {
    if (!isReady)
      throw new Error(
        t(
          isNodeOnline && isRemote
            ? 'node.account.required'
            : 'app.core.notReadyBody'
        )
      )
    setPublishing(true)
    try {
      let file: DocumentPickerAsset
      if (Platform.OS === 'web') {
        const blob = await (await fetch(recording.uri)).blob()
        const extension = blob.type.includes('mp4')
          ? 'm4a'
          : blob.type.includes('ogg')
            ? 'ogg'
            : 'webm'
        const webFile = new File([blob], `voice-${Date.now()}.${extension}`, {
          type: blob.type,
        })
        file = {
          uri: recording.uri,
          name: webFile.name,
          size: webFile.size,
          mimeType: webFile.type,
          lastModified: webFile.lastModified,
          file: webFile,
        }
      } else {
        const info = await FileSystem.getInfoAsync(recording.uri)
        if (!info.exists || info.isDirectory)
          throw new Error(t('chat.voiceRecordingFailed'))
        file = {
          uri: recording.uri,
          name: `voice-${Date.now()}.m4a`,
          size: info.size,
          mimeType: 'audio/mp4',
          lastModified: Date.now(),
        }
      }
      const result = await publishFileAsset(file)
      if (!result) throw new Error(t('chat.attachmentFailed'))
      return {
        kind: 'audio',
        cid: result.transfer.cid || parseMostLink(result.link).cid,
        fileName: result.file.name,
        link: result.link,
        mimeType: file.mimeType,
        size: file.size,
      }
    } finally {
      setPublishing(false)
    }
  }

  const openDownloadModal = () => {
    setDownloadLinkInput('')
    setDownloadIntent(null)
    setDownloadLinkError('')
    setDownloadModalOpen(true)
  }

  const closeDownloadModal = () => {
    setDownloadModalOpen(false)
    setDownloadIntent(null)
    setDownloadLinkError('')
    setOpenDownloadAfterComplete(false)
  }

  const handleHardwareBack = useEffectEvent(() => {
    const action = getRootBackAction({
      activeTab,
      downloadModalOpen,
      transfersOpen: activeTab === 'node' && nodeView === 'transfers',
      nodeStatusOpen: activeTab === 'node' && nodeView === 'status',
      loginOpen: activeTab === 'node' && nodeView === 'login',
      filesLibraryOpen:
        PRODUCT_PROFILE.features.chat &&
        activeTab === 'files' &&
        filesView === 'library',
      languageModalOpen,
      discoverRoute,
    })
    if (action === 'closeLanguage') {
      setLanguageModalOpen(false)
      return true
    }
    if (action === 'closeReceive') {
      closeDownloadModal()
      return true
    }
    if (action === 'closeFilesLibrary') {
      setFilesView('contacts')
      return true
    }
    if (action === 'closeTransfers') {
      closeTransfers()
      return true
    }
    if (action === 'closeLogin') {
      closeLogin()
      return true
    }
    if (action === 'closeNodeStatus') {
      closeNodeStatus()
      return true
    }
    if (action === 'closeDiscoverChild') {
      setDiscoverRoute('home')
      return true
    }
    return false
  })

  useEffect(() => {
    if (Platform.OS !== 'android') return
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      handleHardwareBack
    )
    return () => subscription.remove()
  }, [])

  const handleDownloadLinkChange = (value: string) => {
    setDownloadLinkInput(value)
    setDownloadIntent(null)
    setDownloadLinkError('')
    setOpenDownloadAfterComplete(false)
  }

  const handlePasteDownloadLink = async () => {
    try {
      const value = extractReceiveLink(await Clipboard.getStringAsync())
      handleDownloadLinkChange(value)
      if (value) inspectDownloadLink(value)
    } catch {
      setDownloadLinkError(t('app.clipboard.failed'))
    }
  }

  const confirmDisabled =
    !isReady || Boolean(downloadingCid) || folderState.status === 'checking'

  const handleEditDownloadLink = () => {
    if (downloadingCid) return
    setDownloadIntent(null)
    setDownloadLinkError('')
    setOpenDownloadAfterComplete(false)
  }

  const inspectDownloadLink = (link: string) => {
    try {
      setDownloadIntent(inspectReceiveLink(link))
      setDownloadLinkError('')
    } catch (error) {
      setDownloadIntent(null)
      setDownloadLinkError(getMostLinkErrorMessage(error, locale))
    }
  }

  // True when the transfer left out folder files, after listing them.
  const alertUnavailableFiles = (transfer: MobileTransfer) => {
    const paths = transfer.unavailablePaths || []
    if (paths.length === 0) return false
    const shown = paths.slice(0, UNAVAILABLE_FILES_SHOWN)
    if (paths.length > shown.length) shown.push('…')
    alert(
      t('app.download.partialTitle', { count: paths.length }),
      t('app.download.partialBody', { files: shown.join('\n') })
    )
    return true
  }

  const handleConfirmDownload = async (selectedFiles?: FolderFile[]) => {
    if (!downloadIntent || !guardReady()) return

    const intent = downloadIntent
    const shouldOpen = openDownloadAfterComplete
    setDownloadingCid(intent.cid)
    setDownloadModalOpen(false)
    setDownloadIntent(null)
    setDownloadLinkError('')
    setOpenDownloadAfterComplete(false)
    openTransfers()
    try {
      const transfer = await core.downloadLink({
        link: intent.link,
        ...(selectedFiles
          ? {
              selectedFiles: selectedFiles.map(({ path, cid }) => ({
                path,
                cid,
              })),
            }
          : {}),
      })
      if (alertUnavailableFiles(transfer)) return
      const holding = core
        .getSnapshot()
        .holdings.find(item => item.cid === intent.cid)
      if (shouldOpen && holding) {
        alert(
          t('app.download.completeTitle'),
          t(
            isRemote
              ? 'app.download.remoteCompleteBody'
              : 'app.download.completeBody'
          ),
          [
            { text: t('app.download.later') },
            {
              text: t('app.download.openOther'),
              onPress: () => {
                void handleOpenHolding(holding)
              },
            },
          ]
        )
      } else {
        toast(
          t(
            isRemote
              ? 'app.download.remoteCompleteBody'
              : 'app.download.completeBody'
          ),
          'success'
        )
      }
    } catch (error) {
      alert(t('app.download.failedTitle'), getFriendlyCoreError(error, locale))
    } finally {
      setDownloadingCid(null)
    }
  }

  // Chat pictures and voice messages arrive in the message itself; other
  // files ask first and show their progress on the transfer page.
  const handleReceiveAttachment = async (attachment: ChatAttachment) => {
    const intent = inspectReceiveLink(attachment.link)
    if (attachment.kind !== 'image' && attachment.kind !== 'audio') {
      openDownloadIntent({ ...intent, size: attachment.size }, true)
      return
    }
    if (!guardReady()) return
    try {
      await core.downloadLink({ link: intent.link, background: true })
    } catch (error) {
      toast(getFriendlyCoreError(error, locale), 'error')
    }
  }

  const handleRetryTransfer = async (transfer: MobileTransfer) => {
    if (!guardReady()) return
    if (transfer.kind === 'publish') {
      await handlePublishFile()
      return
    }
    if (!transfer.link) {
      alert(
        t('app.download.retryUnavailableTitle'),
        t('app.download.retryUnavailableBody')
      )
      return
    }

    setRetryingTransferId(transfer.id)
    try {
      const retried = await core.downloadLink({
        link: transfer.link,
        selectedFiles: transfer.selectedFiles,
      })
      if (alertUnavailableFiles(retried)) return
      toast(
        t(
          isRemote
            ? 'app.download.remoteCompleteBody'
            : 'app.download.completeBody'
        ),
        'success'
      )
    } catch (error) {
      alert(t('app.download.retryFailed'), getFriendlyCoreError(error, locale))
    } finally {
      setRetryingTransferId(null)
    }
  }

  const handleShowTransferDetails = (transfer: MobileTransfer) => {
    alert(
      t('app.transfer.errorTitle'),
      transfer.message || t('app.transfer.noDetails')
    )
  }

  const handleSendFeedback = (transfer?: MobileTransfer) => {
    const report = buildFeedbackReport({
      appName: PRODUCT_PROFILE.displayName,
      version: appConfig.expo.version,
      system:
        Platform.OS === 'web'
          ? navigator.userAgent
          : `${Platform.OS} ${Platform.Version}`,
      node: isRemote ? 'remote' : 'built-in',
      prompt: t('node.about.feedbackPrompt'),
      transfer,
    })
    mailText.offer(t('node.about.feedback'), report)
  }

  const handleDeleteHolding = (holding: MobileHolding) => {
    if (!guardReady()) return
    const accountOnly = holding.accountOnly === true
    const sharedHere = holding.folderShare === true && !accountOnly
    alert(
      t(
        accountOnly
          ? 'app.holding.deleteRecordTitle'
          : sharedHere
            ? 'files.folder.unshareTitle'
            : 'app.holding.deleteTitle'
      ),
      t(
        accountOnly
          ? 'app.holding.deleteRecordBody'
          : sharedHere
            ? 'files.folder.unshareBody'
            : 'app.holding.deleteBody',
        { fileName: holding.fileName }
      ),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: () => {
            setDeletingCid(holding.cid)
            void core
              .deleteHolding({ cid: holding.cid })
              .then(() =>
                toast(
                  t(
                    accountOnly
                      ? 'app.holding.recordDeleted'
                      : sharedHere
                        ? 'files.folder.unshared'
                        : 'app.holding.deleted'
                  ),
                  'success'
                )
              )
              .catch(error => {
                alert(
                  t('app.holding.deleteFailedTitle'),
                  getFriendlyCoreError(error, locale)
                )
              })
              .finally(() => setDeletingCid(null))
          },
        },
      ]
    )
  }

  const handleDeleteHoldings = (
    holdings: MobileHolding[],
    onDone: () => void
  ) => {
    if (!guardReady()) return
    const deleteAll = async () => {
      try {
        for (const holding of holdings) {
          setDeletingCid(holding.cid)
          await core.deleteHolding({ cid: holding.cid })
        }
        toast(
          t(
            holdings.every(holding => holding.accountOnly)
              ? 'app.holding.recordDeleted'
              : 'app.holding.deleted'
          ),
          'success'
        )
        onDone()
      } catch (error) {
        alert(
          t('app.holding.deleteFailedTitle'),
          getFriendlyCoreError(error, locale)
        )
      } finally {
        setDeletingCid(null)
      }
    }
    alert(
      t('files.deleteSelected.title'),
      t('files.deleteSelected.body', { count: holdings.length }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: () => void deleteAll(),
        },
      ]
    )
  }

  const updateLibrary = async (
    update: () => Promise<void>,
    success: MessageKey
  ) => {
    if (!guardReady()) return false
    try {
      await update()
      toast(t(success), 'success')
      return true
    } catch (error) {
      const code =
        error instanceof Error && 'code' in error ? String(error.code) : ''
      alert(
        t('files.error.updateTitle'),
        code === 'FILE_NAME_CONFLICT' || code === 'CONFLICT'
          ? t('files.error.nameConflict')
          : code === 'INVALID_FILE_NAME' || code === 'HTTP_400'
            ? t('files.error.invalidName')
            : getFriendlyCoreError(error, locale)
      )
      return false
    }
  }

  const handleMoveFiles = (
    files: Array<{ cid: string; fileName: string }>,
    renamed: boolean
  ) =>
    updateLibrary(
      () => core.moveFiles({ files }),
      renamed ? 'files.toast.renamed' : 'files.toast.moved'
    )

  const handleRenameFolder = (oldPath: string, newPath: string) =>
    updateLibrary(
      () => core.renameFolder({ oldPath, newPath }),
      'files.toast.renamed'
    )

  const handleSetStarred = (cids: string[], starred: boolean) =>
    updateLibrary(
      () => core.setStarred({ cids, starred }),
      starred ? 'files.toast.starred' : 'files.toast.unstarred'
    )

  const handleCopyHoldingLink = async (holding: MobileHolding) => {
    await Clipboard.setStringAsync(buildWebShareLink(holding.shareLink))
    markCopied(holding.cid)
    toast(t('node.action.copied'), 'success')
  }

  const handleDownloadHolding = (holding: MobileHolding) => {
    openDownloadIntent({
      cid: holding.cid,
      fileName: holding.fileName,
      link: holding.shareLink,
    })
  }

  const handleShareFolder = async (folder: FileFolder) => {
    if (!guardReady()) return
    // The phone's own node checks its files itself: right after a start the
    // list does not yet say which of them are there.
    const shareState = isRemote
      ? getFolderShareState(currentSnapshot.holdings, folder.path)
      : null
    if (shareState && !shareState.canShare) {
      alert(
        t('files.folder.shareFailedTitle'),
        t(
          shareState.reason === 'missingLocalFiles'
            ? 'files.folder.shareRequiresLocalFiles'
            : 'files.folder.shareEmpty'
        )
      )
      return
    }

    setSharingFolderPath(folder.path)
    try {
      const result = await core.shareFolder({ path: folder.path })
      await Clipboard.setStringAsync(buildWebShareLink(result.link))
      toast(t('files.folder.shared'), 'success', [
        {
          label: t('common.share'),
          onPress: () => void shareMostLink(result.link),
        },
      ])
    } catch (error) {
      const code =
        error instanceof Error && 'code' in error ? String(error.code) : ''
      const known = FOLDER_SHARE_ERRORS[code]
      alert(
        t('files.folder.shareFailedTitle'),
        known
          ? t(known)
          : error instanceof Error
            ? error.message
            : t('app.file.shareFailedBody')
      )
    } finally {
      setSharingFolderPath(null)
    }
  }

  const handleCancelTransfer = async (transfer: MobileTransfer) => {
    if (!transfer.cid || transfer.kind !== 'download') return
    setCancellingTransferCid(transfer.cid)
    try {
      await core.cancelDownload({ cid: transfer.cid })
      toast(t('core.error.downloadCancelled'))
    } catch (error) {
      alert(t('app.download.retryFailed'), getFriendlyCoreError(error, locale))
    } finally {
      setCancellingTransferCid(null)
    }
  }

  const prepareHoldingFile = async (holding: MobileHolding) => {
    const mimeType = getMimeType(holding.fileName)
    const exported = await core.exportHolding({
      cid: holding.cid,
      fileName: holding.fileName,
      mimeType,
    })
    const fileUri = toFileUri(exported.filePath)
    const { name: fileName } = parseFileDisplayPath(exported.fileName)
    if (Platform.OS === 'web') {
      return {
        ...exported,
        fileName,
        fileUri,
        mimeType,
      }
    }
    const info = await FileSystem.getInfoAsync(fileUri)
    if (!info.exists) throw new Error(t('app.file.exportMissing'))

    return {
      ...exported,
      fileName,
      fileUri,
      mimeType: getMimeType(fileName),
    }
  }

  const handleShareHolding = async (holding: MobileHolding) => {
    if (!guardReady()) return
    setExportingCid(holding.cid)
    try {
      if (!(await Sharing.isAvailableAsync())) {
        throw new Error(t('app.device.shareUnavailable'))
      }
      const exported = await prepareHoldingFile(holding)
      await Sharing.shareAsync(exported.fileUri, {
        mimeType: exported.mimeType,
        dialogTitle: t('app.file.shareDialog', {
          fileName: exported.fileName,
        }),
      })
    } catch (error) {
      alert(
        t('app.file.shareFailedTitle'),
        error instanceof Error ? error.message : t('app.file.shareFailedBody')
      )
    } finally {
      setExportingCid(null)
    }
  }

  const handleOpenHolding = (holding: MobileHolding) => {
    if (!guardReady()) return
    if (holding.kind === 'collection') {
      showHoldingDetails(holding)
      return
    }
    if (
      Platform.OS !== 'web' &&
      !canPreviewFile(holding.fileName, holding.size)
    ) {
      return handleOpenExternally(holding)
    }
    previewCidRef.current = holding.cid
    setPreviewHolding(holding)
  }

  const loadPreviewUri = async (holding: MobileHolding) => {
    const source = await prepareHoldingFile(holding)
    if (previewCidRef.current !== holding.cid) {
      await releasePreviewSource(source)
      throw new Error('The preview was closed')
    }
    previewSourceRef.current = source
    return source.fileUri
  }

  const releasePreviewSource = async (
    source: SaveSource & { fileUri: string }
  ) => {
    if (source.fileUri.startsWith('blob:')) URL.revokeObjectURL(source.fileUri)
    else await releaseExportedFile(source)
  }

  const closePreview = () => {
    const source = previewSourceRef.current
    previewSourceRef.current = null
    previewCidRef.current = ''
    setPreviewHolding(null)
    if (source) void releasePreviewSource(source)
  }

  const handleOpenExternally = async (holding: MobileHolding) => {
    if (!guardReady()) return
    // The other app reads the file after the preview is gone.
    if (previewCidRef.current === holding.cid) previewSourceRef.current = null
    setExportingCid(holding.cid)
    try {
      const exported = await prepareHoldingFile(holding)
      if (Platform.OS === 'android') {
        const contentUri = exported.fileUri.startsWith('content://')
          ? exported.fileUri
          : await FileSystem.getContentUriAsync(exported.fileUri)
        await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
          data: contentUri,
          flags: 1,
          type: exported.mimeType,
        })
        return
      }

      if (!(await Sharing.isAvailableAsync())) {
        throw new Error(t('app.device.openUnavailable'))
      }
      await Sharing.shareAsync(exported.fileUri, {
        mimeType: exported.mimeType,
        dialogTitle: t('app.file.openDialog', {
          fileName: exported.fileName,
        }),
      })
    } catch (error) {
      alert(
        t('app.file.openFailedTitle'),
        error instanceof Error ? error.message : t('app.file.openFailedBody')
      )
    } finally {
      setExportingCid(null)
    }
  }

  // The user has the file now, so the copy made for saving can go. Chat shows
  // images and plays voice from the same copies; the core limits those. A
  // copy recorded in the holding is the core's to remove.
  const releaseExportedFile = async ({
    filePath,
    mimeType,
    holding,
  }: SaveSource) => {
    if (
      holding.localPath === filePath ||
      Platform.OS === 'web' ||
      isRemote ||
      /^(image|audio)\//.test(mimeType) ||
      !filePath.startsWith(`${getCoreStoragePath()}/downloads/`)
    ) {
      return
    }
    await FileSystem.deleteAsync(toFileUri(filePath), {
      idempotent: true,
    }).catch(() => {})
  }

  // Returns the saved name, or null when there is nothing to report: the user
  // cancelled, or the browser or share sheet shows the result itself.
  const saveFileToDevice = async (file: {
    fileUri: string
    fileName: string
    mimeType: string
    size: number
  }): Promise<string | null> => {
    if (Platform.OS === 'web') {
      triggerWebFile(file.fileUri, file.fileName)
      return null
    }
    if (Platform.OS === 'ios') {
      const { Directory, File } = await import('expo-file-system')
      let destination: InstanceType<typeof Directory>
      try {
        destination = await Directory.pickDirectoryAsync()
      } catch (pickError) {
        if (pickError instanceof Error && /cancel/i.test(pickError.message)) {
          return null
        }
        throw pickError
      }
      const target = new File(destination, file.fileName)
      await new File(file.fileUri).copy(target, { overwrite: true })
      return file.fileName
    }
    if (Platform.OS !== 'android') {
      if (!(await Sharing.isAvailableAsync())) {
        throw new Error(t('app.device.exportUnavailable'))
      }
      await Sharing.shareAsync(file.fileUri, {
        mimeType: file.mimeType,
        dialogTitle: t('app.file.saveDialog', { fileName: file.fileName }),
      })
      return null
    }

    const initialUri =
      FileSystem.StorageAccessFramework.getUriForDirectoryInRoot('Download')
    const permission =
      await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync(
        initialUri
      )
    if (!permission.granted) return null

    const saved = await saveFileToDirectory(
      file.fileUri,
      permission.directoryUri,
      file.fileName,
      file.mimeType,
      file.size
    )
    return saved.fileName
  }

  const alertSaved = (fileName: string) =>
    alert(
      t('app.file.saveSuccessTitle'),
      t('app.file.saveSuccessBody', { fileName })
    )

  const alertSaveFailed = (error: unknown) =>
    alert(
      t('app.file.saveFailedTitle'),
      error instanceof Error &&
        'code' in error &&
        error.code === 'ERR_EXPORT_INCOMPLETE'
        ? t('app.file.saveIncompleteBody')
        : t('app.file.saveFailedBody')
    )

  const handleSaveHolding = async (holding: MobileHolding) => {
    if (!guardReady()) return
    setExportingCid(holding.cid)
    let saveSource: SaveSource | null = null
    try {
      const exported = await prepareHoldingFile(holding)
      saveSource = exported
      const savedName = await saveFileToDevice({
        ...exported,
        fileName:
          Platform.OS === 'android'
            ? getSafeSaveFileName(exported.fileName, holding.cid)
            : exported.fileName,
      })
      if (savedName) alertSaved(savedName)
    } catch (error) {
      alertSaveFailed(error)
    } finally {
      if (saveSource && previewCidRef.current !== holding.cid) {
        await releaseExportedFile(saveSource)
      }
      setExportingCid(null)
    }
  }

  const handleSaveSource = async () => {
    try {
      const fileUri = await getSourceArchiveUri()
      const info =
        Platform.OS === 'web' ? null : await FileSystem.getInfoAsync(fileUri)
      const savedName = await saveFileToDevice({
        fileUri,
        fileName: SOURCE_FILE_NAME,
        mimeType: 'application/zip',
        size: info?.exists ? info.size : 0,
      })
      if (savedName) alertSaved(savedName)
    } catch (error) {
      alertSaveFailed(error)
    }
  }

  const openExternalUrl = async (url: string) => {
    try {
      if (
        Platform.OS === 'web' &&
        (url === SUPPORT_URL || url === ACCOUNT_DELETION_URL)
      ) {
        window.location.assign(url)
        return
      }
      await Linking.openURL(url)
    } catch {
      alert(t('app.link.openFailed'), url)
    }
  }

  const openLanguageMenu = () => {
    setLanguageModalOpen(true)
  }

  const isDiscoverChild = activeTab === 'explore' && discoverRoute !== 'home'
  const isFilesLibrary =
    PRODUCT_PROFILE.features.chat &&
    activeTab === 'files' &&
    filesView === 'library'
  const isChatDetail = activeTab === 'chat' && chatDetailRoute
  const isTransfersPage = activeTab === 'node' && nodeView === 'transfers'
  const isNodeStatusPage = activeTab === 'node' && nodeView === 'status'
  const isLoginPage = activeTab === 'node' && nodeView === 'login'
  const isSecondaryPage =
    isDiscoverChild ||
    isFilesLibrary ||
    isTransfersPage ||
    isNodeStatusPage ||
    isLoginPage
  const hideTabBar =
    isDiscoverChild ||
    isChatDetail ||
    isFilesLibrary ||
    isTransfersPage ||
    isNodeStatusPage ||
    isLoginPage
  const headerTitle = isTransfersPage
    ? t('nav.transfers')
    : isNodeStatusPage
      ? t('me.nodeTitle')
      : isLoginPage
        ? t('node.account.signIn')
        : isDiscoverChild
          ? t(discoverRoute === 'games' ? 'games.title' : 'quickSend.title')
          : isFilesLibrary
            ? t('nav.files')
            : t(TAB_LABEL_KEYS[activeTab])
  const headerBackLabel = isSecondaryPage ? t('common.back') : ''

  const handleHeaderBack = () => {
    if (isTransfersPage) {
      closeTransfers()
      return
    }
    if (isLoginPage) {
      closeLogin()
      return
    }
    if (isNodeStatusPage) {
      closeNodeStatus()
      return
    }
    if (isDiscoverChild) {
      setDiscoverRoute('home')
      return
    }
    if (isFilesLibrary) {
      setFilesView('contacts')
      return
    }
  }

  if (!startupComplete) {
    return (
      <AppSafeAreaProvider>
        <SafeAreaView
          edges={['top', 'right', 'bottom', 'left']}
          style={styles.startupScreen}
        >
          <ActivityIndicator size="large" color={theme.colors.accent} />
          <Text style={styles.startupTitle}>{t('app.node.starting')}</Text>
        </SafeAreaView>
      </AppSafeAreaProvider>
    )
  }

  if (webGate) {
    return (
      <AppSafeAreaProvider>
        <SafeAreaView
          edges={['top', 'right', 'bottom', 'left']}
          style={styles.screen}
        >
          <StatusBar
            barStyle={theme.statusBarStyle}
            backgroundColor={theme.colors.background}
          />
          {webGate === 'login' ? (
            <LoginScreen
              standalone
              client={core}
              nodeHost={formatNodeHost(currentSnapshot.node.endpoint || '')}
              onChangeNode={() => updateWebRoute(CONNECT_PATH)}
            />
          ) : (
            <ConnectScreen
              standalone
              client={core}
              snapshot={currentSnapshot}
              onConnected={() => {
                if (core.getSnapshot().node.authenticated === true)
                  leaveWebGate()
                else updateWebRoute(LOGIN_PATH, true)
              }}
              onContinue={
                isNodeOnline
                  ? () => updateWebRoute(LOGIN_PATH, true)
                  : undefined
              }
              onOpenUrl={url => void openExternalUrl(url)}
            />
          )}
        </SafeAreaView>
      </AppSafeAreaProvider>
    )
  }

  return (
    <AppSafeAreaProvider>
      <SafeAreaView
        edges={['top', 'right', 'bottom', 'left']}
        style={styles.screen}
      >
        <View pointerEvents="none" style={styles.backgroundDecorations}>
          <View style={styles.backgroundGlowPrimary} />
          <View style={styles.backgroundGlowSecondary} />
          <View style={styles.backgroundGlowTertiary} />
        </View>
        <StatusBar
          barStyle={theme.statusBarStyle}
          backgroundColor={theme.colors.background}
        />
        {isSecondaryPage ? (
          <View
            style={[
              styles.header,
              accessibilityLayout ? styles.headerAccessibility : null,
            ]}
          >
            <View style={styles.headerLeft}>
              {isSecondaryPage ? (
                <IconButton
                  accessibilityLabel={headerBackLabel}
                  onPress={handleHeaderBack}
                  style={styles.headerIconButton}
                  variant="ghost"
                >
                  <ChevronLeft size={22} color={theme.colors.text} />
                </IconButton>
              ) : null}
              <View style={styles.headerTitleStack}>
                <Text maxFontSizeMultiplier={1.4} style={styles.headerEyebrow}>
                  {PRODUCT_PROFILE.displayName}
                </Text>
                <Text
                  maxFontSizeMultiplier={1.8}
                  numberOfLines={1}
                  style={styles.mainHeaderTitle}
                >
                  {headerTitle}
                </Text>
              </View>
            </View>
          </View>
        ) : null}

        <View style={styles.content}>
          <View
            style={[
              styles.tabPanel,
              activeTab !== 'files' ? styles.tabPanelHidden : null,
            ]}
          >
            {filesView === 'contacts' ? (
              <ContactsScreen
                channels={joinedChannels}
                client={core}
                snapshot={currentSnapshot}
                onChannelsChange={setJoinedChannels}
                onOpenChannel={openContactChannel}
              />
            ) : (
              <FilesScreen
                actionDisabled={!isReady || publishing}
                copiedCid={copiedCid}
                deletingCid={deletingCid}
                detailRequest={holdingDetailRequest}
                exportingCid={exportingCid}
                receiveDisabled={Boolean(downloadingCid)}
                sharingFolderPath={sharingFolderPath}
                reselectToken={reselectTokens.files}
                snapshot={currentSnapshot}
                onCopyHoldingLink={handleCopyHoldingLink}
                onDeleteHolding={handleDeleteHolding}
                onDownloadHolding={handleDownloadHolding}
                onOpenHolding={handleOpenHolding}
                onOpenExternally={
                  Platform.OS === 'web' ? undefined : handleOpenExternally
                }
                onMoveFiles={handleMoveFiles}
                onRenameFolder={handleRenameFolder}
                onSetStarred={handleSetStarred}
                onDeleteHoldings={handleDeleteHoldings}
                onPublishFile={handlePublishFile}
                onReceiveLink={openDownloadModal}
                onSaveHolding={handleSaveHolding}
                onShareHolding={handleShareHolding}
                onShareFolder={handleShareFolder}
              />
            )}
          </View>
          <View
            style={[
              styles.tabPanel,
              activeTab !== 'explore' ? styles.tabPanelHidden : null,
            ]}
          >
            {discoverRoute === 'games' ? (
              <GamesScreen
                blockedReason={isRemote ? 'games.unavailable' : null}
                client={core}
              />
            ) : discoverRoute === 'send' ? (
              <QuickSendScreen
                // Another node or account starts with an empty list.
                key={`${currentSnapshot.node.endpoint || ''}|${currentSnapshot.node.userAddress || ''}`}
                active={activeTab === 'explore'}
                client={core}
                snapshot={currentSnapshot}
                blockedReason={
                  isRemote && !currentSnapshot.node.endpoint
                    ? 'status.offline.noNodeDetailFiles'
                    : !currentSnapshot.node.userAddress || isGuest
                      ? 'quickSend.signedOut'
                      : null
                }
                remote={isRemote}
                ready={isReady}
                onSignIn={openLogin}
                revision={currentSnapshot.quickSendRevision || 0}
                textEnabled={PRODUCT_PROFILE.features.quickSendText}
                load={options => core.loadQuickSend(options)}
                post={input => core.postQuickSend(input)}
                remove={id => core.removeQuickSend(id)}
                pickFile={pickQuickSendFile}
                onOpenFile={holding => void handleOpenHolding(holding)}
                onSaveFile={holding => void handleSaveHolding(holding)}
                onShareFile={holding => void handleShareHolding(holding)}
                onReceiveFile={item => void handleReceiveQuickSendFile(item)}
              />
            ) : (
              <DiscoverScreen
                reselectToken={reselectTokens.explore}
                onJoinChannel={() => {
                  changeTab('chat')
                  setJoinChannelRequest(current => current + 1)
                }}
                onReceiveFile={openDownloadModal}
                onOpenFiles={openFileLibrary}
                onOpenTransfers={openTransfers}
                onOpenQuickSend={() => setDiscoverRoute('send')}
                onOpenGames={() => setDiscoverRoute('games')}
              />
            )}
          </View>
          {PRODUCT_PROFILE.features.chat ? (
            <View
              style={[
                styles.tabPanel,
                activeTab !== 'chat' ? styles.tabPanelHidden : null,
              ]}
            >
              <ChatScreen
                client={core}
                active={activeTab === 'chat'}
                joinRequest={joinChannelRequest}
                onUnreadChange={setChatUnread}
                notificationsEnabled={
                  chatNotifications.enabled &&
                  chatNotifications.permissionAllowed
                }
                onOpenNotification={openContactChannel}
                onChannelsChange={setJoinedChannels}
                channels={joinedChannels}
                openChannelRequest={openChannelRequest}
                onDetailChange={setChatDetailRoute}
                onOpenNode={openNodeStatus}
                onSignIn={openLogin}
                onReceiveFile={openDownloadModal}
                onPublishAttachment={handlePublishChatAttachment}
                onPublishVoiceMessage={handlePublishVoiceMessage}
                onSaveAttachment={handleSaveHolding}
                onReceiveAttachment={attachment =>
                  void handleReceiveAttachment(attachment)
                }
                onOpenAttachment={holding =>
                  // The chat shows pictures itself; "open" there means
                  // another app.
                  Platform.OS !== 'web' &&
                  getMimeType(holding.fileName).startsWith('image/')
                    ? handleOpenExternally(holding)
                    : handleOpenHolding(holding)
                }
                snapshot={currentSnapshot}
              />
            </View>
          ) : null}
          <View
            style={[
              styles.tabPanel,
              activeTab !== 'node' ? styles.tabPanelHidden : null,
            ]}
          >
            {nodeView === 'me' ? (
              <MeScreen
                snapshot={currentSnapshot}
                username={currentSnapshot.node.username}
                onOpenProfile={() => setProfileOpen(true)}
                onOpenFiles={openFileLibrary}
                onOpenNode={openNodeStatus}
                onSignIn={openLogin}
                onOpenTransfers={openTransfers}
                onOpenLanguage={openLanguageMenu}
                onOpenAbout={() => setAboutOpen(true)}
                notificationsEnabled={chatNotifications.enabled}
                notificationPermissionAllowed={
                  chatNotifications.permissionAllowed
                }
                notificationsDisabled={
                  !chatNotifications.ready || chatNotifications.working
                }
                onToggleNotifications={() => {
                  if (chatNotifications.enabled) {
                    void chatNotifications.toggle()
                  } else {
                    alert(
                      t('chat.notifications.title'),
                      t('chat.notifications.hint'),
                      [
                        { text: t('common.cancel'), style: 'cancel' },
                        {
                          text: t('chat.notifications.enable'),
                          onPress: () => {
                            void chatNotifications.toggle()
                          },
                        },
                      ]
                    )
                  }
                }}
              />
            ) : nodeView === 'transfers' ? (
              <TransfersScreen
                cancellingCid={cancellingTransferCid}
                isReady={isReady}
                reselectToken={reselectTokens.node}
                retryingTransferId={retryingTransferId}
                snapshot={currentSnapshot}
                runtimeStatus={transferRuntimeStatus}
                onCancelDownload={handleCancelTransfer}
                onOpenHolding={showHoldingDetails}
                onRetryTransfer={handleRetryTransfer}
                onShowTransferDetails={handleShowTransferDetails}
                onSendFeedback={handleSendFeedback}
              />
            ) : nodeView === 'login' ? (
              <LoginScreen
                client={core}
                nodeHost={
                  isRemote
                    ? formatNodeHost(currentSnapshot.node.endpoint || '')
                    : t('node.connection.local')
                }
                onChangeNode={openNodeStatus}
                // The web leaves /login/ on its own once signed in.
                onSignedIn={Platform.OS === 'web' ? undefined : closeLogin}
              />
            ) : Platform.OS === 'web' ? (
              <ConnectScreen
                client={core}
                snapshot={currentSnapshot}
                onOpenUrl={url => void openExternalUrl(url)}
              />
            ) : (
              <NodeScreen
                client={core}
                retryStartDisabled={isCoreBusy}
                snapshot={currentSnapshot}
                onOpenPrivacy={() => openExternalUrl(PRIVACY_URL)}
                onOpenSupport={() => openExternalUrl(SUPPORT_URL)}
                onOpenAccountDeletion={() =>
                  openExternalUrl(ACCOUNT_DELETION_URL)
                }
                onOpenTerms={() => openExternalUrl(TERMS_URL)}
                onRetryStartCore={handleStartCore}
                onOpenUrl={url => void openExternalUrl(url)}
                onSignIn={openLogin}
              />
            )}
          </View>
        </View>

        <ProfileScreen
          visible={profileOpen}
          onClose={() => setProfileOpen(false)}
          username={currentSnapshot.node.username}
          address={currentSnapshot.node.userAddress || ''}
          client={core}
          deviceCert={isGuest ? '' : core?.getIdentity?.()?.device.cert || ''}
          onSignOut={
            currentSnapshot.node.username && !isGuest
              ? confirmSignOut
              : undefined
          }
          signingOut={signingOut}
        />
        <AboutMostBox
          visible={aboutOpen}
          onClose={() => setAboutOpen(false)}
          onOpenPrivacy={() => openExternalUrl(PRIVACY_URL)}
          onOpenTerms={() => openExternalUrl(TERMS_URL)}
          onOpenSupport={() => openExternalUrl(SUPPORT_URL)}
          onOpenAccountDeletion={() => openExternalUrl(ACCOUNT_DELETION_URL)}
          onSendFeedback={() => handleSendFeedback()}
          onSaveSource={() => void handleSaveSource()}
        />

        {!hideTabBar ? (
          <View style={styles.tabBar}>
            {PRODUCT_PROFILE.features.chat ? (
              <TabButton
                active={activeTab === 'chat'}
                unread={chatUnread}
                icon={
                  <MessageCircle
                    size={21}
                    color={
                      activeTab === 'chat'
                        ? theme.colors.accent
                        : theme.colors.textSecondary
                    }
                  />
                }
                label={t('nav.chat')}
                onPress={() => changeTab('chat')}
              />
            ) : null}
            <TabButton
              active={activeTab === 'files'}
              icon={
                PRODUCT_PROFILE.features.chat ? (
                  <Users
                    size={21}
                    color={
                      activeTab === 'files'
                        ? theme.colors.accent
                        : theme.colors.textSecondary
                    }
                  />
                ) : (
                  <HardDrive
                    size={21}
                    color={
                      activeTab === 'files'
                        ? theme.colors.accent
                        : theme.colors.textSecondary
                    }
                  />
                )
              }
              label={t(
                PRODUCT_PROFILE.features.chat ? 'nav.contacts' : 'nav.files'
              )}
              onPress={() => changeTab('files')}
            />
            <TabButton
              active={activeTab === 'explore'}
              icon={
                <Compass
                  size={21}
                  color={
                    activeTab === 'explore'
                      ? theme.colors.accent
                      : theme.colors.textSecondary
                  }
                />
              }
              label={t('nav.discover')}
              onPress={() => changeTab('explore')}
            />
            <TabButton
              active={activeTab === 'node'}
              icon={
                <UserRound
                  size={21}
                  color={
                    activeTab === 'node'
                      ? theme.colors.accent
                      : theme.colors.textSecondary
                  }
                />
              }
              label={t('nav.me')}
              onPress={() => changeTab('node')}
            />
          </View>
        ) : null}

        <FilePreview
          busy={Boolean(exportingCid)}
          file={
            previewHolding && {
              cid: previewHolding.cid,
              fileName: parseFileDisplayPath(previewHolding.fileName).name,
            }
          }
          loadUri={() => loadPreviewUri(previewHolding!)}
          onClose={closePreview}
          onOpenExternally={
            Platform.OS === 'web'
              ? undefined
              : () => void handleOpenExternally(previewHolding!)
          }
          onSave={() => void handleSaveHolding(previewHolding!)}
        />

        <Modal
          animationType="fade"
          onRequestClose={() => setLanguageModalOpen(false)}
          transparent
          visible={languageModalOpen}
        >
          <View style={styles.languageModalOverlay}>
            <BottomSheetCard style={styles.languageModalCard}>
              <View style={styles.modalHeader}>
                <Text style={styles.languageModalTitle}>
                  {t('common.language.choose')}
                </Text>
                <IconButton
                  accessibilityLabel={t('common.close')}
                  onPress={() => setLanguageModalOpen(false)}
                  variant="ghost"
                >
                  <X size={20} color={theme.colors.textSecondary} />
                </IconButton>
              </View>
              <View style={styles.languageOptions}>
                {LOCALES.map(item => {
                  const selected = item === locale
                  return (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      key={item}
                      onPress={() => {
                        setLocale(item)
                        setLanguageModalOpen(false)
                      }}
                      style={({ pressed }) => [
                        styles.languageOption,
                        selected ? styles.languageOptionSelected : null,
                        pressed ? styles.pressablePressed : null,
                      ]}
                    >
                      <Text
                        style={[
                          styles.languageOptionText,
                          selected ? styles.languageOptionTextSelected : null,
                        ]}
                      >
                        {localeNames[item]}
                      </Text>
                      {selected ? (
                        <Check size={18} color={theme.colors.accent} />
                      ) : null}
                    </Pressable>
                  )
                })}
              </View>
            </BottomSheetCard>
          </View>
          <FeedbackModalHost />
        </Modal>

        <Modal
          animationType="slide"
          onRequestClose={closeDownloadModal}
          transparent
          visible={downloadModalOpen}
        >
          <View style={styles.modalOverlay}>
            <KeyboardAvoidingView
              behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
              style={styles.modalKeyboard}
            >
              {downloadIntent && folderState.status === 'folder' ? (
                <View style={styles.folderSheet}>
                  <FolderReceiveCard
                    disabled={!isReady || Boolean(downloadingCid)}
                    files={folderState.files}
                    folderName={downloadIntent.fileName}
                    onClose={closeDownloadModal}
                    onConfirm={files => void handleConfirmDownload(files)}
                  />
                </View>
              ) : (
                <ScrollView
                  bounces={false}
                  contentContainerStyle={styles.modalScrollContent}
                  keyboardShouldPersistTaps="handled"
                >
                  <BottomSheetCard
                    style={[
                      styles.modalCard,
                      accessibilityLayout
                        ? styles.modalCardAccessibility
                        : null,
                    ]}
                  >
                    <View style={styles.modalHeader}>
                      <View style={styles.modalTitleGroup}>
                        <ListChecks size={20} color={theme.colors.accent} />
                        <Text
                          maxFontSizeMultiplier={1.5}
                          numberOfLines={2}
                          style={styles.modalTitle}
                        >
                          {downloadIntent
                            ? t('app.receive.confirmTitle')
                            : t('app.receive.title')}
                        </Text>
                      </View>
                      <IconButton
                        accessibilityLabel={t('common.close')}
                        hitSlop={8}
                        onPress={closeDownloadModal}
                        style={styles.closeButton}
                        variant="ghost"
                      >
                        <X size={20} color={theme.colors.textSecondary} />
                      </IconButton>
                    </View>

                    {downloadIntent ? (
                      <View style={styles.downloadPreview}>
                        <View
                          style={[
                            styles.previewTopRow,
                            accessibilityLayout
                              ? styles.previewTopRowAccessibility
                              : null,
                          ]}
                        >
                          <Text
                            maxFontSizeMultiplier={2}
                            numberOfLines={2}
                            style={styles.previewFileName}
                          >
                            {downloadIntent.fileName}
                          </Text>
                          <Pressable
                            accessibilityRole="button"
                            disabled={Boolean(downloadingCid)}
                            onPress={handleEditDownloadLink}
                            style={({ pressed }) => [
                              styles.editLinkButton,
                              accessibilityLayout
                                ? styles.editLinkButtonAccessibility
                                : null,
                              pressed ? styles.pressablePressed : null,
                            ]}
                          >
                            <Text
                              maxFontSizeMultiplier={1.6}
                              style={styles.editLinkText}
                            >
                              {t('app.receive.changeLink')}
                            </Text>
                          </Pressable>
                        </View>
                        {typeof downloadIntent.size === 'number' ? (
                          <Text style={styles.previewLabel}>
                            {formatAttachmentSize(downloadIntent.size)}
                          </Text>
                        ) : null}
                        <Text
                          maxFontSizeMultiplier={1.6}
                          style={styles.previewLabel}
                        >
                          CID
                        </Text>
                        <Text
                          maxFontSizeMultiplier={1.4}
                          selectable
                          style={styles.previewCid}
                        >
                          {shortCid(downloadIntent.cid)}
                        </Text>
                      </View>
                    ) : (
                      <View style={styles.linkInputGroup}>
                        <View style={styles.inputLabelRow}>
                          <Text
                            maxFontSizeMultiplier={1.8}
                            style={styles.inputLabel}
                          >
                            {t('app.receive.shareLink')}
                          </Text>
                          <Pressable
                            accessibilityRole="button"
                            onPress={handlePasteDownloadLink}
                            style={({ pressed }) => [
                              styles.pasteButton,
                              pressed ? styles.pressablePressed : null,
                            ]}
                          >
                            <Text
                              maxFontSizeMultiplier={1.6}
                              style={styles.pasteButtonText}
                            >
                              {t('app.receive.paste')}
                            </Text>
                          </Pressable>
                        </View>
                        <MostTextInput
                          autoCapitalize="none"
                          autoCorrect={false}
                          editable={!downloadingCid}
                          maxFontSizeMultiplier={1.5}
                          multiline
                          onChangeText={handleDownloadLinkChange}
                          placeholder={t('app.receive.linkPlaceholder')}
                          placeholderTextColor={theme.colors.textMuted}
                          selectionColor={theme.colors.accent}
                          style={styles.linkInput}
                          value={downloadLinkInput}
                        />
                      </View>
                    )}

                    {downloadLinkError ? (
                      <Text
                        accessibilityRole="alert"
                        maxFontSizeMultiplier={1.6}
                        style={styles.errorText}
                      >
                        {downloadLinkError}
                      </Text>
                    ) : null}

                    {folderState.status === 'error' ? (
                      <Text
                        accessibilityRole="alert"
                        maxFontSizeMultiplier={1.6}
                        style={styles.errorText}
                      >
                        {getFriendlyCoreError(folderState.error, locale)}
                      </Text>
                    ) : null}

                    {downloadIntent ? (
                      <Text
                        maxFontSizeMultiplier={1.6}
                        style={styles.consentText}
                      >
                        {t('app.receive.trustHint')}
                      </Text>
                    ) : null}

                    <View
                      style={[
                        styles.modalActions,
                        accessibilityLayout
                          ? styles.modalActionsAccessibility
                          : null,
                      ]}
                    >
                      <MostButton
                        onPress={closeDownloadModal}
                        style={[
                          styles.cancelButton,
                          accessibilityLayout
                            ? styles.modalButtonAccessibility
                            : null,
                        ]}
                        variant="ghost"
                      >
                        {t('common.cancel')}
                      </MostButton>
                      {downloadIntent && folderState.status === 'error' ? (
                        <MostButton
                          onPress={retryFolderFiles}
                          style={[
                            styles.confirmButton,
                            accessibilityLayout
                              ? styles.modalButtonAccessibility
                              : null,
                          ]}
                          variant="primary"
                        >
                          {t('app.receive.checkRetry')}
                        </MostButton>
                      ) : downloadIntent ? (
                        <MostButton
                          disabled={confirmDisabled}
                          onPress={() => void handleConfirmDownload()}
                          labelStyle={[
                            confirmDisabled
                              ? styles.confirmButtonTextDisabled
                              : null,
                          ]}
                          style={[
                            styles.confirmButton,
                            accessibilityLayout
                              ? styles.modalButtonAccessibility
                              : null,
                            confirmDisabled
                              ? styles.confirmButtonDisabled
                              : null,
                          ]}
                          variant="primary"
                        >
                          {downloadingCid
                            ? t('app.receive.downloading')
                            : folderState.status === 'checking'
                              ? t('app.receive.checking')
                              : t('app.receive.confirmDownload')}
                        </MostButton>
                      ) : (
                        <MostButton
                          disabled={!downloadLinkInput.trim()}
                          onPress={() => inspectDownloadLink(downloadLinkInput)}
                          labelStyle={[
                            !downloadLinkInput.trim()
                              ? styles.confirmButtonTextDisabled
                              : null,
                          ]}
                          style={[
                            styles.confirmButton,
                            accessibilityLayout
                              ? styles.modalButtonAccessibility
                              : null,
                            !downloadLinkInput.trim()
                              ? styles.confirmButtonDisabled
                              : null,
                          ]}
                          variant="primary"
                        >
                          {t('app.receive.checkLink')}
                        </MostButton>
                      )}
                    </View>
                  </BottomSheetCard>
                </ScrollView>
              )}
            </KeyboardAvoidingView>
          </View>
          <FeedbackModalHost />
        </Modal>
      </SafeAreaView>
    </AppSafeAreaProvider>
  )
}

type TabButtonProps = {
  active: boolean
  unread?: number
  icon: React.ReactNode
  label: string
  onPress: () => void
}

function TabButton({
  active,
  icon,
  label,
  unread = 0,
  onPress,
}: TabButtonProps) {
  const { t } = useI18n()
  const theme = useMostBoxTheme()
  const styles = appStyles[theme.mode]

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={
        unread
          ? `${label}, ${t('chat.unreadCount', { count: unread > 99 ? '99+' : unread })}`
          : label
      }
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tabButton,
        active ? styles.tabButtonActive : null,
        pressed ? styles.pressablePressed : null,
      ]}
    >
      <View style={styles.tabIcon}>
        {icon}
        {unread > 0 ? (
          <View style={styles.tabBadge}>
            <Text style={styles.tabBadgeText}>
              {unread > 99 ? '99+' : unread}
            </Text>
          </View>
        ) : null}
      </View>
      <Text
        maxFontSizeMultiplier={1.6}
        numberOfLines={1}
        style={[styles.tabText, active ? styles.tabTextActive : null]}
      >
        {label}
      </Text>
    </Pressable>
  )
}

function createStyles(theme: MostBoxTheme) {
  const { colors, radii } = theme

  return StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colors.background,
    },
    backgroundDecorations: {
      display: 'none',
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      overflow: 'hidden',
    },
    backgroundGlowPrimary: {
      position: 'absolute',
      width: 360,
      height: 360,
      top: -180,
      right: -120,
      borderRadius: 180,
      backgroundColor: colors.backgroundGlowPrimary,
    },
    backgroundGlowSecondary: {
      position: 'absolute',
      width: 300,
      height: 300,
      top: 220,
      left: -180,
      borderRadius: 150,
      backgroundColor: colors.backgroundGlowSecondary,
    },
    backgroundGlowTertiary: {
      position: 'absolute',
      width: 260,
      height: 260,
      bottom: -160,
      right: -100,
      borderRadius: 130,
      backgroundColor: colors.backgroundGlowTertiary,
    },
    startupScreen: {
      alignItems: 'center',
      backgroundColor: colors.background,
      flex: 1,
      gap: 10,
      justifyContent: 'center',
    },
    startupTitle: {
      color: colors.textSecondary,
      fontSize: 14,
      fontWeight: '600',
    },
    header: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 12,
      justifyContent: 'space-between',
      minHeight: 56,
      paddingHorizontal: 16,
      borderRadius: 0,
      borderWidth: 0,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderStrong,
      backgroundColor: colors.background,
    },
    headerAccessibility: {
      minHeight: 64,
      paddingVertical: 10,
    },
    headerLeft: {
      alignItems: 'center',
      flex: 1,
      flexDirection: 'row',
      gap: 8,
      minWidth: 0,
    },
    headerTitleStack: {
      flex: 1,
      gap: 1,
      minWidth: 0,
    },
    headerEyebrow: {
      display: 'none',
      color: colors.textMuted,
      fontSize: 10,
      fontWeight: '600',
      letterSpacing: 0.3,
      textTransform: 'uppercase',
    },
    headerIconButton: {
      height: 40,
      width: 40,
    },
    headerActions: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 8,
    },
    mainHeaderTitle: {
      color: colors.text,
      fontSize: 20,
      fontWeight: '700',
    },
    content: {
      flex: 1,
    },
    tabPanel: {
      flex: 1,
    },
    tabPanelHidden: {
      display: 'none',
    },
    tabBar: {
      minHeight: 60,
      flexDirection: 'row',
      alignItems: 'stretch',
      paddingHorizontal: 2,
      paddingVertical: 2,
      borderRadius: 0,
      borderWidth: 0,
      borderTopWidth: 1,
      borderTopColor: colors.borderStrong,
      backgroundColor: colors.surface,
    },
    tabButton: {
      flex: 1,
      minHeight: 54,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 2,
      borderRadius: 0,
      marginHorizontal: 0,
    },
    tabButtonActive: {
      backgroundColor: 'transparent',
    },
    tabIcon: { position: 'relative' },
    tabBadge: {
      position: 'absolute',
      top: -7,
      left: 15,
      minWidth: 17,
      height: 17,
      paddingHorizontal: 4,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.danger,
    },
    tabBadgeText: { color: '#ffffff', fontSize: 10, fontWeight: '700' },
    tabText: {
      alignSelf: 'stretch',
      color: colors.textSecondary,
      fontSize: 11,
      fontWeight: '500',
      textAlign: 'center',
    },
    tabTextActive: {
      color: colors.accent,
      fontWeight: '600',
    },
    pressablePressed: {
      opacity: 0.68,
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: colors.overlay,
    },
    languageModalOverlay: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 20,
      backgroundColor: colors.overlay,
    },
    languageModalCard: {
      maxWidth: 420,
      gap: 14,
      borderBottomLeftRadius: radii.large,
      borderBottomRightRadius: radii.large,
    },
    languageModalTitle: {
      color: colors.text,
      fontSize: 18,
      fontWeight: '700',
    },
    languageOptions: {
      gap: 8,
    },
    languageOption: {
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.medium,
      backgroundColor: colors.glassSubtle,
    },
    languageOptionSelected: {
      borderColor: colors.accent,
      backgroundColor: colors.accentSoft,
    },
    languageOptionText: {
      color: colors.text,
      fontSize: 14,
      fontWeight: '500',
    },
    languageOptionTextSelected: {
      color: colors.accent,
      fontWeight: '600',
    },
    modalKeyboard: {
      flex: 1,
    },
    modalScrollContent: {
      flexGrow: 1,
      alignItems: 'center',
      justifyContent: 'flex-end',
    },
    folderSheet: {
      flex: 1,
      minHeight: 0,
      alignItems: 'center',
      justifyContent: 'flex-end',
    },
    modalCard: {
      width: '100%',
      maxWidth: 520,
      gap: 18,
      paddingHorizontal: 20,
      paddingTop: 18,
      paddingBottom: 24,
      borderTopLeftRadius: radii.large,
      borderTopRightRadius: radii.large,
      borderTopWidth: 1,
      borderTopColor: colors.borderStrong,
      backgroundColor: colors.glassHeavy,
    },
    modalCardAccessibility: {
      gap: 14,
      paddingBottom: 16,
    },
    modalHeader: {
      minHeight: 36,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
    },
    modalTitleGroup: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    modalTitle: {
      flexShrink: 1,
      color: colors.text,
      fontSize: 20,
      fontWeight: '700',
    },
    closeButton: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    linkInputGroup: {
      gap: 8,
    },
    inputLabelRow: {
      minHeight: 36,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
    },
    inputLabel: {
      flex: 1,
      color: colors.text,
      fontSize: 13,
      fontWeight: '600',
    },
    pasteButton: {
      minHeight: 36,
      justifyContent: 'center',
      paddingHorizontal: 10,
      borderRadius: radii.small,
      backgroundColor: colors.accentSoft,
    },
    pasteButtonText: {
      color: colors.accent,
      fontSize: 13,
      fontWeight: '600',
    },
    linkInput: {
      minHeight: 96,
      maxHeight: 164,
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.medium,
      color: colors.text,
      backgroundColor: colors.glassSubtle,
      fontSize: 14,
      lineHeight: 20,
      textAlignVertical: 'top',
    },
    downloadPreview: {
      gap: 5,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.medium,
      backgroundColor: colors.glassSubtle,
    },
    previewTopRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 12,
    },
    previewTopRowAccessibility: {
      flexDirection: 'column',
      gap: 4,
    },
    previewFileName: {
      flex: 1,
      minWidth: 0,
      color: colors.text,
      fontSize: 15,
      fontWeight: '600',
    },
    editLinkButton: {
      minHeight: 36,
      justifyContent: 'center',
      paddingHorizontal: 6,
    },
    editLinkButtonAccessibility: {
      alignSelf: 'flex-start',
    },
    editLinkText: {
      color: colors.accent,
      fontSize: 12,
      fontWeight: '600',
    },
    previewLabel: {
      marginTop: 4,
      color: colors.textMuted,
      fontSize: 10,
      fontWeight: '600',
    },
    previewCid: {
      color: colors.textSecondary,
      fontFamily: Platform.select({
        ios: 'Menlo',
        android: 'monospace',
      }),
      fontSize: 12,
      fontWeight: '500',
    },
    errorText: {
      color: colors.danger,
      fontSize: 12,
      lineHeight: 17,
      fontWeight: '600',
    },
    consentText: {
      color: colors.textSecondary,
      fontSize: 12,
      lineHeight: 18,
      fontWeight: '400',
    },
    modalActions: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      gap: 10,
    },
    modalActionsAccessibility: {
      flexDirection: 'column-reverse',
    },
    modalButtonAccessibility: {
      flex: 0,
      width: '100%',
      minHeight: 56,
    },
    cancelButton: {
      flex: 1,
      minHeight: 46,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 14,
      borderRadius: radii.medium,
      borderWidth: 1,
      borderColor: colors.borderStrong,
      backgroundColor: 'transparent',
    },
    cancelButtonText: {
      color: colors.textSecondary,
      fontSize: 14,
      fontWeight: '600',
    },
    confirmButton: {
      flex: 1.35,
      minHeight: 46,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 14,
      borderRadius: radii.medium,
      backgroundColor: colors.accent,
    },
    confirmButtonPressed: {
      backgroundColor: colors.accentPressed,
    },
    confirmButtonDisabled: {
      backgroundColor: colors.surfaceMuted,
    },
    confirmButtonText: {
      color: colors.onAccent,
      fontSize: 14,
      fontWeight: '600',
    },
    confirmButtonTextDisabled: {
      color: colors.textMuted,
    },
  })
}

const appStyles = {
  light: createStyles(lightTheme),
  dark: createStyles(darkTheme),
} as const
