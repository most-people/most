import b4a from 'b4a'
import { stopBackgroundService } from './backgroundService'
import { Platform } from 'react-native'
import { Worklet } from 'react-native-bare-kit'
import { COMMANDS, EVENTS } from '../../rpc-commands.mjs'
import { getDownloadTimeout } from './downloadTimeout'
import { DISTRIBUTION } from './storeFilePolicy'
import type {
  CancelDownloadInput,
  CancelDownloadResult,
  CoreListener,
  DeleteHoldingInput,
  MoveFilesInput,
  RenameFolderInput,
  SetStarredInput,
  DeleteHoldingResult,
  DownloadLinkInput,
  ExportHoldingInput,
  ExportHoldingResult,
  FolderFile,
  InspectLinkInput,
  MobileCoreSnapshot,
  CreateChannelInput,
  LeaveChannelInput,
  SetChannelRemarkInput,
  SetChannelPinnedInput,
  MobileChannel,
  MobileChannelAttachment,
  MobileChannelMessage,
  MobileMemberProfile,
  SendChannelMessageInput,
  ChannelPresenceInput,
  ChannelVoiceListener,
  MobileLogEntry,
  MobileTransfer,
  MostBoxMobileCore,
  PublishFileInput,
  ShareFolderInput,
  ShareFolderResult,
  NativeScryptRun,
  GuestMerge,
  MobileIdentity,
  AccountSyncStatus,
  QuickSendInput,
  QuickSendItem,
  QuickSendPage,
  GomokuListener,
  GomokuMode,
  GomokuState,
} from './types'

type BareWorkletMostBoxCoreOptions = {
  bundle: string | Uint8Array
  storagePath: string
  /** DHT bootstrap for the built-in node; read once when the core starts. */
  loadBootstrap?: () => Promise<string[]>
  /** Blind relay public key (hex) for the built-in node; read once at start. */
  loadRelayPublicKey?: () => Promise<string>
  /** False: the built-in node leaves the groups of an account alone. */
  chatEnabled?: boolean
}

type RpcEvent = {
  type: string
  requestId?: string
  payload?: unknown
  time?: string
}

type PendingRequest = {
  successTypes: Set<string>
  resolve: (payload: unknown) => void
  reject: (error: Error) => void
  timer: ReturnType<typeof setTimeout>
}

function createInitialSnapshot(storagePath: string): MobileCoreSnapshot {
  return {
    node: {
      status: 'idle',
      peerCount: 0,
      storagePath,
      error: '',
    },
    holdings: [],
    transfers: [],
    channels: [],
    channelMessages: {},
    channelPresence: {},
    logs: [],
  }
}

function createId(prefix: string) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

function nowIso() {
  return new Date().toISOString()
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object') return {}
  return value as Record<string, unknown>
}

function isSnapshot(value: unknown): value is MobileCoreSnapshot {
  const record = asRecord(value)
  return (
    Boolean(record.node) &&
    Array.isArray(record.holdings) &&
    Array.isArray(record.transfers) &&
    (record.channels === undefined || Array.isArray(record.channels)) &&
    (record.channelMessages === undefined ||
      typeof record.channelMessages === 'object') &&
    (record.channelPresence === undefined ||
      typeof record.channelPresence === 'object') &&
    Array.isArray(record.logs)
  )
}

function isTransfer(value: unknown): value is MobileTransfer {
  const record = asRecord(value)
  return (
    typeof record.id === 'string' &&
    (record.kind === 'publish' || record.kind === 'download') &&
    typeof record.status === 'string' &&
    typeof record.fileName === 'string' &&
    typeof record.progress === 'number' &&
    typeof record.message === 'string'
  )
}

function isExportHoldingResult(value: unknown): value is ExportHoldingResult {
  const record = asRecord(value)
  return (
    typeof record.filePath === 'string' &&
    typeof record.fileName === 'string' &&
    typeof record.size === 'number' &&
    Boolean(record.holding)
  )
}

function isDeleteHoldingResult(value: unknown): value is DeleteHoldingResult {
  const record = asRecord(value)
  return typeof record.cid === 'string' && Boolean(record.snapshot)
}

function isCancelDownloadResult(value: unknown): value is CancelDownloadResult {
  const record = asRecord(value)
  return typeof record.cid === 'string' && Boolean(record.snapshot)
}

function isChannel(value: unknown): value is MobileChannel {
  const record = asRecord(value)
  return (
    typeof record.channelId === 'string' &&
    typeof record.channelKey === 'string' &&
    Array.isArray(record.writerCoreKeys) &&
    typeof record.remark === 'string' &&
    typeof record.pinned === 'boolean'
  )
}

function isChannelAttachment(value: unknown): value is MobileChannelAttachment {
  const record = asRecord(value)
  return (
    ['image', 'video', 'audio', 'text', 'file'].includes(String(record.kind)) &&
    typeof record.cid === 'string' &&
    typeof record.fileName === 'string' &&
    typeof record.link === 'string'
  )
}

function isChannelMessage(value: unknown): value is MobileChannelMessage {
  const record = asRecord(value)
  return (
    typeof record.author === 'string' &&
    typeof record.authorName === 'string' &&
    typeof record.content === 'string' &&
    typeof record.timestamp === 'number' &&
    (record.attachment === undefined || isChannelAttachment(record.attachment))
  )
}

function extractChannel(payload: unknown): MobileChannel {
  const record = asRecord(payload)
  const channel = record.channel || payload
  if (isChannel(channel)) return channel
  throw new Error('P2P core returned an invalid channel payload')
}

function extractChannelMessages(payload: unknown): MobileChannelMessage[] {
  const record = asRecord(payload)
  const messages = record.messages || payload
  if (Array.isArray(messages) && messages.every(isChannelMessage))
    return messages
  throw new Error('P2P core returned invalid channel messages')
}

function extractChannelMessage(payload: unknown): MobileChannelMessage {
  const record = asRecord(payload)
  const message = record.message || payload
  if (isChannelMessage(message)) return message
  throw new Error('P2P core returned an invalid channel message')
}

function normalizeFileUri(uri: string) {
  if (uri.startsWith('file://')) {
    return decodeURIComponent(uri.slice('file://'.length))
  }
  return uri
}

function extractSnapshot(payload: unknown) {
  if (isSnapshot(payload)) return payload
  const record = asRecord(payload)
  if (isSnapshot(record.snapshot)) return record.snapshot
  return null
}

function extractTransfer(payload: unknown) {
  const record = asRecord(payload)
  if (isTransfer(record.transfer)) return record.transfer
  if (isTransfer(payload)) return payload
  throw new Error('P2P core returned an invalid transfer payload')
}

function extractExportResult(payload: unknown) {
  if (isExportHoldingResult(payload)) return payload
  throw new Error('P2P core returned an invalid export payload')
}

function extractDeleteResult(payload: unknown) {
  if (isDeleteHoldingResult(payload)) return payload
  throw new Error('P2P core returned an invalid delete payload')
}

function extractCancelDownloadResult(payload: unknown) {
  if (isCancelDownloadResult(payload)) return payload
  throw new Error('P2P core returned an invalid cancel download payload')
}

export class BareWorkletMostBoxCore implements MostBoxMobileCore {
  #options: BareWorkletMostBoxCoreOptions
  #worklet: Worklet | null = null
  #listeners = new Set<CoreListener>()
  #gomokuListeners = new Set<GomokuListener>()
  #voiceListeners = new Set<ChannelVoiceListener>()
  #pending = new Map<string, PendingRequest>()
  #readBuffer = ''
  #snapshot: MobileCoreSnapshot

  constructor(options: BareWorkletMostBoxCoreOptions) {
    this.#options = options
    this.#snapshot = createInitialSnapshot(options.storagePath)
  }

  async start() {
    if (this.#worklet) return

    this.#snapshot.node.status = 'starting'
    this.#snapshot.node.error = ''
    this.#emit()

    try {
      const worklet = new Worklet()
      worklet.IPC.on('data', data => this.#handleData(data as Uint8Array))
      const args = [this.#options.storagePath]
      if (typeof this.#options.bundle === 'string') {
        worklet.start('/mostbox-mobile.bundle', this.#options.bundle, args)
      } else {
        worklet.start('/mostbox-mobile.bundle', this.#options.bundle, args)
      }
      this.#worklet = worklet

      const bootstrap = this.#options.loadBootstrap
        ? await this.#options.loadBootstrap().catch(() => [])
        : []
      const relayPublicKey = this.#options.loadRelayPublicKey
        ? await this.#options.loadRelayPublicKey().catch(() => '')
        : ''
      await this.#request(
        COMMANDS.NODE_START,
        {
          storagePath: this.#options.storagePath,
          bootstrap,
          relayPublicKey,
          distribution: DISTRIBUTION,
          chatEnabled: this.#options.chatEnabled !== false,
        },
        [EVENTS.NODE_READY],
        30000
      )
    } catch (error) {
      this.#snapshot.node.status = 'error'
      this.#snapshot.node.error =
        error instanceof Error ? error.message : 'Failed to start P2P core'
      this.#pushLog('error', this.#snapshot.node.error)
      this.#worklet?.terminate()
      this.#worklet = null
      this.#emit()
      throw error
    }
  }

  async stop() {
    await stopBackgroundService()
    if (!this.#worklet) {
      this.#snapshot.node.status = 'idle'
      this.#emit()
      return
    }

    this.#snapshot.node.status = 'stopping'
    this.#emit()

    try {
      await this.#request(COMMANDS.NODE_STOP, {}, [EVENTS.SNAPSHOT], 5000)
    } catch {
      // The worklet may already be terminating during app shutdown.
    } finally {
      for (const [, pending] of this.#pending) {
        clearTimeout(pending.timer)
        pending.reject(new Error('P2P core stopped'))
      }
      this.#pending.clear()
      this.#worklet?.terminate()
      this.#worklet = null
      this.#snapshot.node.status = 'idle'
      this.#snapshot.node.peerCount = 0
      this.#emit()
    }
  }

  /** v2 chat identity seed (0x-hex), derived natively in the Bare backend. */
  async deriveChatSeed(username: string, password: string): Promise<string> {
    await this.#ensureStarted()
    const result = (await this.#request(
      COMMANDS.IDENTITY_DERIVE,
      { username, password },
      [EVENTS.IDENTITY_DERIVED],
      60000
    )) as { chatSeed?: string }
    if (!/^0x[0-9a-f]{64}$/.test(String(result?.chatSeed))) {
      throw new Error('P2P core did not derive a chat identity')
    }
    return String(result.chatSeed)
  }

  /** Account sync on the built-in node (docs/protocol/v2/chat.md §8). */
  async registerAccountSync(
    identity: MobileIdentity,
    options: { keepAllFiles?: boolean } = {}
  ): Promise<void> {
    await this.#ensureStarted()
    await this.#request(
      COMMANDS.ACCOUNT_SYNC_REGISTER,
      {
        address: identity.address,
        syncKey: identity.syncKey,
        keepAllFiles: options.keepAllFiles,
      },
      [EVENTS.ACCOUNT_SYNC_STATE],
      30000
    )
  }

  async unregisterAccountSync(address: string): Promise<void> {
    await this.#ensureStarted()
    await this.#request(
      COMMANDS.ACCOUNT_SYNC_UNREGISTER,
      { address },
      [EVENTS.ACCOUNT_SYNC_STATE],
      30000
    )
  }

  async mergeGuest(merge: GuestMerge): Promise<void> {
    await this.#ensureStarted()
    await this.#request(
      COMMANDS.GUEST_MERGE,
      { account: merge.account },
      [EVENTS.GUEST_MERGED],
      30000
    )
  }

  async getAccountSyncStatus(address: string): Promise<AccountSyncStatus> {
    await this.#ensureStarted()
    const result = (await this.#request(
      COMMANDS.ACCOUNT_SYNC_STATUS,
      { address },
      [EVENTS.ACCOUNT_SYNC_STATE],
      10000
    )) as {
      status?: {
        registered?: boolean
        devices?: number
        keepAllFiles?: boolean
        missingFiles?: number
      }
    }
    const status = result?.status
    return {
      devices: status?.registered ? Number(status.devices) || 0 : 0,
      keepAllFiles: status?.keepAllFiles === true,
      missingFiles: Number(status?.missingFiles) || 0,
    }
  }

  /** Dev only: native scrypt timing in the Bare backend. */
  async runNativeScryptBenchmark(): Promise<NativeScryptRun[]> {
    await this.#ensureStarted()
    const result = (await this.#request(
      COMMANDS.DEV_SCRYPT_BENCHMARK,
      {},
      [EVENTS.DEV_SCRYPT_BENCHMARK_RESULT],
      600000
    )) as { runs?: NativeScryptRun[] }
    return Array.isArray(result?.runs) ? result.runs : []
  }

  async publishFile(input: PublishFileInput): Promise<MobileTransfer> {
    await this.#ensureStarted()
    const payload = {
      uri: input.uri,
      filePath: normalizeFileUri(input.uri),
      name: input.name,
      size: input.size,
      mimeType: input.mimeType,
      contentBase64: input.contentBytes
        ? b4a.toString(input.contentBytes, 'base64')
        : undefined,
    }

    const result = await this.#request(
      COMMANDS.FILE_PUBLISH,
      payload,
      [EVENTS.PUBLISH_SUCCESS],
      900000
    )
    return extractTransfer(result)
  }

  async shareFolder(input: ShareFolderInput): Promise<ShareFolderResult> {
    await this.#ensureStarted()
    // Every file of the folder is read, so a large one takes minutes.
    return (await this.#request(
      COMMANDS.FILE_SHARE_FOLDER,
      input,
      [EVENTS.FILE_FOLDER_SHARED],
      3600000
    )) as ShareFolderResult
  }

  async downloadLink(input: DownloadLinkInput): Promise<MobileTransfer> {
    await this.#ensureStarted()
    const result = await this.#request(
      COMMANDS.FILE_DOWNLOAD,
      {
        link: input.link,
        selectedFiles: input.selectedFiles,
        background: input.background,
      },
      [EVENTS.DOWNLOAD_SUCCESS],
      getDownloadTimeout(input)
    )
    return extractTransfer(result)
  }

  async inspectLink(input: InspectLinkInput): Promise<FolderFile[] | null> {
    await this.#ensureStarted()
    const result = asRecord(
      await this.#request(
        COMMANDS.FILE_INSPECT_LINK,
        { link: input.link },
        [EVENTS.LINK_INSPECTED],
        90000
      )
    )
    return Array.isArray(result.files) ? (result.files as FolderFile[]) : null
  }

  async cancelDownload(
    input: CancelDownloadInput
  ): Promise<CancelDownloadResult> {
    await this.#ensureStarted()
    const result = await this.#request(
      COMMANDS.FILE_CANCEL_DOWNLOAD,
      { cid: input.cid },
      [EVENTS.DOWNLOAD_CANCELLED],
      10000
    )
    return extractCancelDownloadResult(result)
  }

  async exportHolding(input: ExportHoldingInput): Promise<ExportHoldingResult> {
    await this.#ensureStarted()
    const result = await this.#request(
      COMMANDS.FILE_EXPORT,
      { cid: input.cid, fileName: input.fileName },
      [EVENTS.FILE_EXPORT_SUCCESS],
      900000
    )
    return extractExportResult(result)
  }

  async deleteHolding(input: DeleteHoldingInput): Promise<DeleteHoldingResult> {
    await this.#ensureStarted()
    const result = await this.#request(
      COMMANDS.FILE_DELETE_HOLDING,
      { cid: input.cid },
      [EVENTS.FILE_DELETE_HOLDING_SUCCESS],
      30000
    )
    return extractDeleteResult(result)
  }

  async moveFiles(input: MoveFilesInput) {
    await this.#updateLibrary(COMMANDS.FILE_MOVE, input)
  }

  async renameFolder(input: RenameFolderInput) {
    await this.#updateLibrary(COMMANDS.FILE_RENAME_FOLDER, input)
  }

  async setStarred(input: SetStarredInput) {
    await this.#updateLibrary(COMMANDS.FILE_STAR, input)
  }

  async #updateLibrary(type: string, payload: Record<string, unknown>) {
    await this.#ensureStarted()
    await this.#request(type, payload, [EVENTS.FILE_LIBRARY_UPDATED], 30000)
  }

  async createChannel(input: CreateChannelInput): Promise<MobileChannel> {
    await this.#ensureStarted()
    return extractChannel(
      await this.#request(
        COMMANDS.CHANNEL_CREATE,
        input,
        [EVENTS.CHANNEL_JOINED],
        30000
      )
    )
  }

  async listChannels(): Promise<MobileChannel[]> {
    await this.#ensureStarted()
    const result = await this.#request(
      COMMANDS.CHANNEL_LIST,
      {},
      [EVENTS.CHANNEL_STATUS],
      10000
    )
    const snapshot = extractSnapshot(result)
    if (snapshot) return snapshot.channels || []
    const records = asRecord(result)
    return Array.isArray(records.channels) && records.channels.every(isChannel)
      ? records.channels
      : []
  }

  async leaveChannel(input: LeaveChannelInput): Promise<void> {
    await this.#ensureStarted()
    await this.#request(
      COMMANDS.CHANNEL_LEAVE,
      input,
      [EVENTS.CHANNEL_LEFT],
      30000
    )
  }

  async setChannelRemark(input: SetChannelRemarkInput): Promise<void> {
    await this.#ensureStarted()
    await this.#request(
      COMMANDS.CHANNEL_REMARK_SET,
      input,
      [EVENTS.CHANNEL_UPDATED],
      30000
    )
  }

  async setChannelPinned(input: SetChannelPinnedInput): Promise<void> {
    await this.#ensureStarted()
    await this.#request(
      COMMANDS.CHANNEL_PIN_SET,
      input,
      [EVENTS.CHANNEL_UPDATED],
      30000
    )
  }

  async getChannelMessages(
    channelName: string,
    options: { limit?: number; offset?: number } = {}
  ): Promise<MobileChannelMessage[]> {
    await this.#ensureStarted()
    return extractChannelMessages(
      await this.#request(
        COMMANDS.CHANNEL_MESSAGES,
        { channelName, ...options },
        [EVENTS.CHANNEL_STATUS],
        30000
      )
    )
  }

  async getMessageDelivery(
    channelName: string,
    messageId: string
  ): Promise<number | null> {
    await this.#ensureStarted()
    const { nodes } = asRecord(
      await this.#request(
        COMMANDS.CHANNEL_MESSAGE_DELIVERY,
        { channelName, messageId },
        [EVENTS.CHANNEL_STATUS],
        10000
      )
    )
    return typeof nodes === 'number' ? nodes : null
  }

  async getChannelMemberProfiles(
    channelName: string
  ): Promise<MobileMemberProfile[]> {
    const result = asRecord(
      await this.#request(
        COMMANDS.CHANNEL_MEMBER_PROFILES,
        { channelName },
        [EVENTS.CHANNEL_STATUS],
        30000
      )
    )
    if (!Array.isArray(result.members))
      throw new Error('Invalid member profiles response')
    return result.members
  }

  async updateChannelMemberProfile(input: SendChannelMessageInput) {
    await this.#request(
      COMMANDS.CHANNEL_MEMBER_PROFILE_SET,
      input,
      [EVENTS.CHANNEL_UPDATED],
      30000
    )
  }

  async sendChannelPresence({
    channelName,
    signed,
    action,
  }: ChannelPresenceInput) {
    if (!this.#worklet || this.#snapshot.node.status !== 'ready') return
    const commands = {
      join: COMMANDS.CHANNEL_PRESENCE_JOIN,
      heartbeat: COMMANDS.CHANNEL_PRESENCE_HEARTBEAT,
      leave: COMMANDS.CHANNEL_PRESENCE_LEAVE,
    }
    await this.#request(
      commands[action],
      { channelName, signed },
      [EVENTS.CHANNEL_PRESENCE],
      30000
    )
  }

  async sendChannelVoice({ channelName, signed }: SendChannelMessageInput) {
    if (!this.#worklet || this.#snapshot.node.status !== 'ready')
      throw new Error('P2P core is not ready')
    await this.#request(
      COMMANDS.CHANNEL_VOICE_SEND,
      { channelName, signed },
      [EVENTS.CHANNEL_VOICE_SENT],
      10000
    )
  }

  subscribeChannelVoice(listener: ChannelVoiceListener) {
    this.#voiceListeners.add(listener)
    return () => {
      this.#voiceListeners.delete(listener)
    }
  }

  async sendChannelMessage(
    input: SendChannelMessageInput
  ): Promise<MobileChannelMessage> {
    await this.#ensureStarted()
    return extractChannelMessage(
      await this.#request(
        COMMANDS.CHANNEL_SEND,
        input,
        [EVENTS.CHANNEL_MESSAGE],
        30000
      )
    )
  }

  // Quick send (docs/protocol/v2/chat.md §8.4).
  async #quickSend(type: string, payload: Record<string, unknown>) {
    await this.#ensureStarted()
    const result = asRecord(
      await this.#request(type, payload, [EVENTS.QUICK_SEND_RESULT], 20000)
    )
    return result.result
  }

  async listQuickSend(
    address: string,
    options: { before?: string | null } = {}
  ): Promise<QuickSendPage> {
    return (await this.#quickSend(COMMANDS.QUICK_SEND_LIST, {
      address,
      before: options.before ?? undefined,
    })) as QuickSendPage
  }

  async sendQuickSend(
    address: string,
    input: QuickSendInput
  ): Promise<QuickSendItem> {
    return (await this.#quickSend(COMMANDS.QUICK_SEND_SEND, {
      address,
      ...input,
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
    })) as QuickSendItem
  }

  async deleteQuickSend(address: string, id: string) {
    await this.#quickSend(COMMANDS.QUICK_SEND_DELETE, { address, id })
  }

  // Random-match Gomoku (docs/protocol/v2/gomoku.md).
  async #gomoku(type: string, payload: Record<string, unknown> = {}) {
    await this.#ensureStarted()
    const result = asRecord(
      await this.#request(type, payload, [EVENTS.GOMOKU_STATE], 20000)
    )
    return result.state as GomokuState
  }

  getGomoku() {
    return this.#gomoku(COMMANDS.GOMOKU_GET)
  }

  startGomoku(mode: GomokuMode) {
    return this.#gomoku(COMMANDS.GOMOKU_START, { mode })
  }

  nextGomoku(mode?: GomokuMode) {
    return this.#gomoku(COMMANDS.GOMOKU_NEXT, mode ? { mode } : {})
  }

  leaveGomoku() {
    return this.#gomoku(COMMANDS.GOMOKU_LEAVE)
  }

  sendGomokuMessage(text: string) {
    return this.#gomoku(COMMANDS.GOMOKU_SEND, { text })
  }

  playGomokuMove(cell: number) {
    return this.#gomoku(COMMANDS.GOMOKU_MOVE, { cell })
  }

  blockGomoku() {
    return this.#gomoku(COMMANDS.GOMOKU_BLOCK)
  }

  subscribeGomoku(listener: GomokuListener) {
    this.#gomokuListeners.add(listener)
    return () => {
      this.#gomokuListeners.delete(listener)
    }
  }

  getSnapshot() {
    return this.#clone()
  }

  subscribe(listener: CoreListener) {
    this.#listeners.add(listener)
    listener(this.#clone())
    return () => {
      this.#listeners.delete(listener)
    }
  }

  async #ensureStarted() {
    if (!this.#worklet) {
      await this.start()
    }
  }

  #request(
    type: string,
    payload: Record<string, unknown>,
    successTypes: string[],
    timeoutMs: number
  ) {
    if (!this.#worklet) {
      return Promise.reject(new Error('P2P core is not running'))
    }

    const requestId = createId(type.replace(/[^a-z0-9]+/gi, '_'))

    return new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(requestId)
        reject(new Error(`P2P core request timed out: ${type}`))
      }, timeoutMs)

      this.#pending.set(requestId, {
        successTypes: new Set(successTypes),
        resolve,
        reject,
        timer,
      })

      this.#writeCommand({
        id: requestId,
        type,
        payload,
      })
    })
  }

  #writeCommand(command: Record<string, unknown>) {
    const line = `${JSON.stringify(command)}\n`
    this.#worklet?.IPC.write(b4a.from(line))
  }

  #handleData(data: Uint8Array) {
    this.#readBuffer += b4a.toString(data)

    let newlineIndex = this.#readBuffer.indexOf('\n')
    while (newlineIndex !== -1) {
      const line = this.#readBuffer.slice(0, newlineIndex).trim()
      this.#readBuffer = this.#readBuffer.slice(newlineIndex + 1)
      if (line) {
        try {
          this.#handleEvent(JSON.parse(line) as RpcEvent)
        } catch (error) {
          this.#pushLog(
            'error',
            error instanceof Error ? error.message : 'Invalid P2P core event'
          )
        }
      }
      newlineIndex = this.#readBuffer.indexOf('\n')
    }
  }

  #handleEvent(event: RpcEvent) {
    const snapshot = extractSnapshot(event.payload)
    if (snapshot) {
      this.#snapshot = snapshot
      this.#emit()
    }

    if (event.type === EVENTS.GOMOKU_STATE) {
      const state = asRecord(event.payload).state
      if (state && typeof state === 'object') {
        for (const listener of this.#gomokuListeners) {
          listener(state as GomokuState)
        }
      }
    }

    if (event.type === EVENTS.CHANNEL_VOICE) {
      const voice = asRecord(event.payload).event
      for (const listener of this.#voiceListeners) listener(voice)
    }

    if (event.type === EVENTS.ERROR) {
      const record = asRecord(event.payload)
      const message =
        typeof record.message === 'string'
          ? record.message
          : 'P2P core command failed'
      this.#pushLog('error', message)

      if (event.requestId && this.#pending.has(event.requestId)) {
        const pending = this.#pending.get(event.requestId)
        if (pending) {
          clearTimeout(pending.timer)
          this.#pending.delete(event.requestId)
          const error = new Error(message) as Error & { code?: string }
          if (typeof record.code === 'string') error.code = record.code
          pending.reject(error)
        }
      }
      return
    }

    if (event.requestId && this.#pending.has(event.requestId)) {
      const pending = this.#pending.get(event.requestId)
      if (pending && pending.successTypes.has(event.type)) {
        clearTimeout(pending.timer)
        this.#pending.delete(event.requestId)
        pending.resolve(event.payload)
      }
    }
  }

  #pushLog(level: MobileLogEntry['level'], message: string) {
    this.#snapshot.logs = [
      {
        id: createId('log'),
        time: nowIso(),
        level,
        message,
      },
      ...this.#snapshot.logs,
    ].slice(0, 50)
    this.#emit()
  }

  #emit() {
    const snapshot = this.#clone()
    for (const listener of this.#listeners) {
      listener(snapshot)
    }
  }

  #clone(): MobileCoreSnapshot {
    return {
      node: { ...this.#snapshot.node },
      holdings: this.#snapshot.holdings.map(holding => ({ ...holding })),
      transfers: this.#snapshot.transfers.map(transfer => ({ ...transfer })),
      channels: (this.#snapshot.channels || []).map(channel => ({
        ...channel,
        writerCoreKeys: [...channel.writerCoreKeys],
      })),
      channelMessages: Object.fromEntries(
        Object.entries(this.#snapshot.channelMessages || {}).map(
          ([key, items]) => [
            key,
            items.map(item => ({
              ...item,
              attachment: item.attachment ? { ...item.attachment } : undefined,
            })),
          ]
        )
      ),
      channelPresence: Object.fromEntries(
        Object.entries(this.#snapshot.channelPresence || {}).map(
          ([key, items]) => [key, items.map(item => ({ ...item }))]
        )
      ),
      quickSendRevision: this.#snapshot.quickSendRevision,
      logs: this.#snapshot.logs.map(log => ({ ...log })),
    }
  }
}
