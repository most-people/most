export type NodeRuntimeStatus =
  'idle' | 'starting' | 'ready' | 'stopping' | 'error'

export type SeedStatus = 'queued' | 'joining' | 'active' | 'paused' | 'error'

export type TransferStatus =
  'queued' | 'running' | 'completed' | 'failed' | 'waitingCore'

export type TransferKind = 'publish' | 'download'

export type LogLevel = 'info' | 'warn' | 'error'

export type NodeMode = 'local' | 'remote'

/** 持久化的身份只含设备密钥和授权证书，不含账号种子。 */
export type MobileIdentity = {
  /** 2 = v2 chat identity; older stored identities sign in again. */
  version: number
  username: string
  address: string
  syncKey: string
  device: { publicKey: string; secretKey: string; cert: string }
  /**
   * Set for a guest: an identity made on this device without a password. The
   * private key stays here so its certificate can be renewed.
   */
  guest?: {
    secret: string
    /** Nodes that may hold data of this guest: LOCAL_NODE or a node URL. */
    nodes: string[]
  }
}

/**
 * A guest's signed permission to give its data to one account. Kept until
 * every node the guest used has moved it; the guest's key is gone by then.
 */
export type GuestMerge = {
  guest: string
  account: string
  signature: string
  /** Nodes still to do. */
  nodes: string[]
}

export type RemoteNodeConfig = {
  url: string
  invite: string
}

export type NodeHistoryItem = RemoteNodeConfig & {
  local: boolean
  preferred: boolean
  current: boolean
  updatedAt: number
}

export type AccountSyncInfo = {
  /** 已登录时，当前节点就是这个账号的一台设备，自动同步。 */
  available: boolean
  /** 已知的同账号设备数（含本机）；只有 1 台时界面提示风险。 */
  devices: number
  /** 这台设备是否保存账号文件列表里的全部文件。 */
  keepAllFiles: boolean
  /** 文件列表里本机还没有内容的文件数。 */
  missingFiles: number
}

export type AccountSyncStatus = Omit<AccountSyncInfo, 'available'>

export type MobileHolding = {
  cid: string
  fileName: string
  kind?: 'file' | 'collection'
  folderShare?: boolean
  fileCount?: number
  size: number
  status: SeedStatus
  topicJoined: boolean
  peerCount: number
  source: 'published' | 'downloaded'
  shareLink: string
  localAvailable?: boolean
  localPath?: string
  /** Only in the account's file list: another device has the file. */
  accountOnly?: boolean
  starred?: boolean
}

export type MobileTransfer = {
  phase?: 'downloading' | 'verifying' | 'completed'
  totalBytes?: number
  completedBytes?: number
  id: string
  kind: TransferKind
  status: TransferStatus
  fileName: string
  cid?: string
  link?: string
  /** Files chosen from a folder link; a retry asks for the same ones. */
  selectedFiles?: FolderFileRef[]
  /** Chosen folder files that had no online seeder. */
  unavailablePaths?: string[]
  /** See DownloadLinkInput. */
  background?: boolean
  progress: number
  message: string
}

export type MobileLogEntry = {
  id: string
  time: string
  level: LogLevel
  message: string
}

export type MobileChannelAttachment = {
  kind: 'image' | 'video' | 'audio' | 'text' | 'file'
  cid: string
  fileName: string
  link: string
  mimeType?: string
  size?: number
}

export type MobileChannel = {
  name: string
  channelId: string
  channelKey: string
  key: string
  type: string
  /** Public channel (channel-keys §4). */
  public?: boolean
  remark: string
  pinned: boolean
  createdAt: string
  lastMessageAt: string
  localWriterCoreKey: string
  writerCoreKeys: string[]
  peerCount: number
}

export type MobileChannelMessage = {
  clientMessageId?: string
  type?: string
  author: string
  authorName: string
  avatar?: string
  content: string
  mentions?: Array<{
    address: string
    label: string
    start: number
    end: number
  }>
  timestamp: number
  attachment?: MobileChannelAttachment
}

export type MobileChannelPresence = {
  channelKey: string
  channelId: string
  address: string
  displayName?: string
  avatar?: string
  profileUpdatedAt?: number
  lastSeen: number
  online: boolean
  local?: boolean
  status?: string
  sessionId?: string
}

export type ConnectionPath =
  'open' | 'lan' | 'holepunch' | 'direct' | 'relay' | 'unknown'

export type NodeState = {
  status: NodeRuntimeStatus
  peerCount: number
  /** 本机连接按路径计数（docs/connection-path-design.md）；远程节点模式缺省 */
  connectionPaths?: Record<ConnectionPath, number>
  /** HyperDHT 是否能连上 P2P 网络；未知时缺省 */
  networkOnline?: boolean
  storagePath: string
  error: string
  mode?: NodeMode
  endpoint?: string
  authenticated?: boolean
  userAddress?: string
  username?: string
  /** The identity is a guest made on this device. */
  guest?: boolean
  /** An account was signed in here, but it needs its password again. */
  loginExpired?: boolean
  /** Why the guest's data is not in the account yet on this node. */
  guestMergeError?: 'unsupported' | 'failed'
  /** Device certificate expiry and when to remind about renewal (ms). */
  deviceCertExpiresAt?: number
  deviceCertRenewAt?: number
  fallbackFrom?: string
}

/** Quick send (docs/protocol/v2/chat.md §8.4). */
export type QuickSendPlatform =
  'android' | 'ios' | 'windows' | 'macos' | 'linux' | 'web'

export type QuickSendItem = {
  id: string
  type: 'text' | 'file'
  text?: string
  cid?: string
  fileName?: string
  size?: number
  from: { platform: QuickSendPlatform }
  sentAt: number
  deviceId: string
  mine: boolean
  /** Files only: this device holds the file. */
  localAvailable?: boolean
  /** Files only: this device is fetching it by itself now. */
  receiving?: boolean
}

export type QuickSendPage = {
  items: QuickSendItem[]
  nextBefore: string | null
}

export type QuickSendInput = { text: string } | { cid: string }

/** Random-match Gomoku (docs/protocol/v2/gomoku.md), as the core reports it. */
export type GomokuMode = 'normal' | 'opening' | 'blocked'
export type GomokuColor = 'black' | 'white'
export type GomokuGameState = {
  cells: number[]
  turn: GomokuColor | null
  myColor: GomokuColor
  lastMove: number | null
  moves: number
  winLine: number[] | null
  result: 'win' | 'lose' | 'draw' | null
}
export type GomokuMessage = {
  from: 'me' | 'opponent'
  seq: number
  text: string
  at: number
}
export type GomokuState = {
  status: 'idle' | 'searching' | 'matched' | 'ended'
  mode: GomokuMode
  endReason: 'left' | 'disconnected' | 'invalid' | 'blocked' | null
  lobbyPeers: number
  messages: GomokuMessage[]
  game: GomokuGameState | null
}
export type GomokuListener = (state: GomokuState) => void

export type MobileCoreSnapshot = {
  node: NodeState
  holdings: MobileHolding[]
  transfers: MobileTransfer[]
  /** Changes when quick send items change; read the list again. */
  quickSendRevision?: number
  logs: MobileLogEntry[]
  channels?: MobileChannel[]
  /** Goes up when a remote node's groups must be read again. */
  channelsVersion?: number
  channelMessages?: Record<string, MobileChannelMessage[]>
  channelPresence?: Record<string, MobileChannelPresence[]>
}

export type PublishFileInput = {
  uri: string
  name: string
  size: number
  mimeType?: string
  contentBytes?: Uint8Array
  webFile?: Blob
}

export type FolderFileRef = {
  path: string
  cid: string
}

export type FolderFile = FolderFileRef & {
  size: number
  localAvailable: boolean
}

export type DownloadLinkInput = {
  link: string
  selectedFiles?: FolderFileRef[]
  /** A chat picture or sync: does not keep the user from signing out. */
  background?: boolean
}

export type InspectLinkInput = {
  link: string
}

export type ShareFolderInput = {
  path: string
}

export type ShareFolderResult = {
  cid: string
  fileName: string
  link: string
}

export type CancelDownloadInput = {
  cid: string
}

export type CancelDownloadResult = {
  cid: string
  snapshot: MobileCoreSnapshot
}

export type ExportHoldingInput = {
  cid: string
  fileName?: string
  mimeType?: string
}

export type DeleteHoldingInput = {
  cid: string
}

export type MoveFilesInput = {
  /** New names with their folders, such as `Photos/2026/a.jpg`. */
  files: Array<{ cid: string; fileName: string }>
}

export type RenameFolderInput = {
  oldPath: string
  newPath: string
}

export type SetStarredInput = {
  cids: string[]
  starred: boolean
}

export type DeleteHoldingResult = {
  cid: string
  snapshot: MobileCoreSnapshot
}

export type ExportHoldingResult = {
  filePath: string
  fileName: string
  size: number
  holding: MobileHolding
}

export type CreateChannelInput = { name: string; type?: string }
export type LeaveChannelInput = { channelName: string }
export type SetChannelRemarkInput = { channelName: string; remark: string }
export type SetChannelPinnedInput = { channelName: string; pinned: boolean }
/** A message body signed by this device (docs/protocol/v2/signatures.md §4). */
export type SendChannelMessageInput = {
  channelName: string
  signed: {
    body: Record<string, unknown>
    device: string
    cert: string
    sig: string
  }
}
/** The voiceEvent projection of server/src/core/voiceRouting.js. */
export type ChannelVoiceListener = (event: unknown) => void
export type ChannelPresenceInput = SendChannelMessageInput & {
  action: 'join' | 'leave' | 'heartbeat'
}

export type MobileMemberProfile = {
  address: string
  displayName?: string
  avatar?: string
  tag?: Record<string, string> | null
  profileUpdatedAt?: number
}

export type CoreListener = (snapshot: MobileCoreSnapshot) => void

export type MostBoxMobileCore = {
  start: () => Promise<void>
  stop: () => Promise<void>
  publishFile: (input: PublishFileInput) => Promise<MobileTransfer>
  shareFolder: (input: ShareFolderInput) => Promise<ShareFolderResult>
  downloadLink: (input: DownloadLinkInput) => Promise<MobileTransfer>
  /** Files of a folder link; null when the link is a single file. */
  inspectLink?: (input: InspectLinkInput) => Promise<FolderFile[] | null>
  cancelDownload: (input: CancelDownloadInput) => Promise<CancelDownloadResult>
  exportHolding: (input: ExportHoldingInput) => Promise<ExportHoldingResult>
  deleteHolding: (input: DeleteHoldingInput) => Promise<DeleteHoldingResult>
  moveFiles: (input: MoveFilesInput) => Promise<void>
  renameFolder: (input: RenameFolderInput) => Promise<void>
  setStarred: (input: SetStarredInput) => Promise<void>
  getSnapshot: () => MobileCoreSnapshot
  subscribe: (listener: CoreListener) => () => void
  createChannel?: (input: CreateChannelInput) => Promise<MobileChannel>
  listChannels?: () => Promise<MobileChannel[]>
  leaveChannel?: (input: LeaveChannelInput) => Promise<void>
  setChannelRemark?: (input: SetChannelRemarkInput) => Promise<void>
  setChannelPinned?: (input: SetChannelPinnedInput) => Promise<void>
  getChannelMessages?: (
    channelName: string,
    options?: { limit?: number; offset?: number }
  ) => Promise<MobileChannelMessage[]>
  /** Nodes that hold a message sent from this one; null when unknown. */
  getMessageDelivery?: (
    channelName: string,
    messageId: string
  ) => Promise<number | null>
  sendChannelPresence?: (input: ChannelPresenceInput) => Promise<void>
  sendChannelVoice?: (input: SendChannelMessageInput) => Promise<void>
  subscribeChannelVoice?: (listener: ChannelVoiceListener) => () => void
  getChannelMemberProfiles?: (
    channelName: string
  ) => Promise<MobileMemberProfile[]>
  updateChannelMemberProfile?: (input: SendChannelMessageInput) => Promise<void>
  sendChannelMessage?: (
    input: SendChannelMessageInput
  ) => Promise<MobileChannelMessage>
  /** Quick send; only the built-in node has it. */
  listQuickSend?: (
    address: string,
    options?: { before?: string | null }
  ) => Promise<QuickSendPage>
  sendQuickSend?: (
    address: string,
    input: QuickSendInput
  ) => Promise<QuickSendItem>
  deleteQuickSend?: (address: string, id: string) => Promise<void>
  /** Random-match Gomoku; only the built-in node has it. */
  getGomoku?: () => Promise<GomokuState>
  startGomoku?: (mode: GomokuMode) => Promise<GomokuState>
  nextGomoku?: (mode?: GomokuMode) => Promise<GomokuState>
  leaveGomoku?: () => Promise<GomokuState>
  sendGomokuMessage?: (text: string) => Promise<GomokuState>
  playGomokuMove?: (cell: number) => Promise<GomokuState>
  blockGomoku?: () => Promise<GomokuState>
  /** Every state change the core pushes, until the returned call. */
  subscribeGomoku?: (listener: GomokuListener) => () => void
  /** Account sync (docs/protocol/v2/chat.md §8): the signed-in account on this node. */
  registerAccountSync: (
    identity: MobileIdentity,
    options?: { keepAllFiles?: boolean }
  ) => Promise<void>
  unregisterAccountSync: (address: string) => Promise<void>
  getAccountSyncStatus: (address: string) => Promise<AccountSyncStatus>
  /** Gives the guest's data on this node to the signed-in account. */
  mergeGuest: (merge: GuestMerge) => Promise<void>
}

export type MostBoxMobileClient = MostBoxMobileCore & {
  getIdentity?: () => MobileIdentity | null
  connectRemote: (input: RemoteNodeConfig) => Promise<void>
  switchToLocal: () => Promise<void>
  /** Web: leaves the node without choosing another one. */
  disconnect: () => Promise<void>
  /** The address these credentials sign in as; does not sign in. */
  previewAddress: (input: {
    username: string
    password: string
  }) => Promise<string>
  signIn: (input: {
    username: string
    password: string
  }) => Promise<MobileIdentity>
  /** Reissues the device certificate with a new validity period. */
  changeDeviceCertTtl: (input: {
    password: string
    ttlMs: number
  }) => Promise<void>
  signOut: () => Promise<void>
  getNodeHistory: () => NodeHistoryItem[]
  getAccountSync: () => Promise<AccountSyncInfo>
  setKeepAllFiles: (enabled: boolean) => Promise<void>
  /** Quick send for the signed-in account; rejects on a remote node. */
  loadQuickSend: (options?: {
    before?: string | null
  }) => Promise<QuickSendPage>
  postQuickSend: (input: QuickSendInput) => Promise<QuickSendItem>
  removeQuickSend: (id: string) => Promise<void>
  /** Gomoku on the built-in node; rejects on a remote node. */
  getGomoku: () => Promise<GomokuState>
  startGomoku: (mode: GomokuMode) => Promise<GomokuState>
  nextGomoku: (mode?: GomokuMode) => Promise<GomokuState>
  leaveGomoku: () => Promise<GomokuState>
  sendGomokuMessage: (text: string) => Promise<GomokuState>
  playGomokuMove: (cell: number) => Promise<GomokuState>
  blockGomoku: () => Promise<GomokuState>
  subscribeGomoku: (listener: GomokuListener) => () => void
  /** Dev only: native scrypt timing in the Bare backend. */
  runNativeScryptBenchmark?: () => Promise<NativeScryptRun[]>
  /** DHT bootstrap of the built-in node; empty means the upstream default. */
  getBootstrap?: () => Promise<string[]>
  /** Saved for the next start of the built-in node. */
  setBootstrap?: (bootstrap: string[]) => Promise<void>
  /** Blind relay public key (hex) of the built-in node; empty means none. */
  getRelayPublicKey?: () => Promise<string>
  /** Saved for the next start of the built-in node. */
  setRelayPublicKey?: (relayPublicKey: string) => Promise<void>
}

export type NativeScryptRun = {
  logN: number
  memoryMiB: number
  timesMs: number[]
  medianMs: number | null
  error?: string
}
