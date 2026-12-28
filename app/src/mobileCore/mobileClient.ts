import type {
  AccountSyncInfo,
  CancelDownloadInput,
  CoreListener,
  DeleteHoldingInput,
  DownloadLinkInput,
  InspectLinkInput,
  ExportHoldingInput,
  MobileCoreSnapshot,
  MobileIdentity,
  MostBoxMobileClient,
  MostBoxMobileCore,
  PublishFileInput,
  CreateChannelInput,
  LeaveChannelInput,
  SetChannelRemarkInput,
  SetChannelPinnedInput,
  MobileChannel,
  MobileChannelMessage,
  SendChannelMessageInput,
  ChannelPresenceInput,
  ChannelVoiceListener,
  RemoteNodeConfig,
  ShareFolderInput,
  QuickSendInput,
  GomokuListener,
  GomokuMode,
} from './types'
import { BareWorkletMostBoxCore } from './workletClient'
import { RemoteMostBoxCore } from '../remoteNode/remoteCore'
import {
  buildNodeHistory,
  clearPreferredRemote,
  saveRemoteNode,
  type StoredRemoteNode,
} from '../remoteNode/connectionHistory'
import {
  createMobileIdentity,
  deriveMobileAddress,
  deviceCertRenewAt,
  reissueMobileDeviceCert,
  readDeviceCertExpiry,
} from '../remoteNode/identity'
import { resolveRemoteUrl } from '../remoteNode/protocol'
import {
  loadBootstrap,
  loadMobileIdentity,
  loadRelayPublicKey,
  loadRemoteNodes,
  saveBootstrap,
  saveRelayPublicKey,
  saveMobileIdentity,
  saveRemoteNodes,
} from '../remoteNode/storage'
import { hasActiveTransfers, startPreferredOrLocal } from './nodeSelection'
const LOCAL_DAEMON_CONFIG: RemoteNodeConfig = {
  url: 'http://localhost:1976',
  invite: '',
}

type MobileNodeClientOptions = {
  bundle: string | Uint8Array
  storagePath: string
  remoteOnly?: boolean
  remoteEnabled?: boolean
}

export class MobileNodeClient implements MostBoxMobileClient {
  #local: BareWorkletMostBoxCore
  #active: MostBoxMobileCore
  #activeUnsubscribe: (() => void) | null = null
  #listeners = new Set<CoreListener>()
  #snapshot: MobileCoreSnapshot
  #identity: MobileIdentity | null = null
  #nodes: StoredRemoteNode[] = []
  #mode: 'local' | 'remote' = 'local'
  #remoteConfig: RemoteNodeConfig | null = null
  #remoteOnly: boolean
  #remoteEnabled: boolean
  #started = false
  #fallbackFrom = ''

  constructor(options: MobileNodeClientOptions) {
    this.#remoteOnly = options.remoteOnly === true
    this.#remoteEnabled = options.remoteEnabled !== false
    this.#mode = this.#remoteOnly ? 'remote' : 'local'
    this.#local = new BareWorkletMostBoxCore({
      ...options,
      loadBootstrap,
      loadRelayPublicKey,
    })
    this.#active = this.#local
    this.#snapshot = this.#decorateSnapshot(this.#local.getSnapshot())
    this.#subscribeActive()
  }

  async start() {
    if (this.#started) {
      await this.#active.start()
      return
    }
    this.#started = true
    ;[this.#identity, this.#nodes] = await Promise.all([
      loadMobileIdentity(),
      loadRemoteNodes(),
    ])
    const preferred = this.#remoteEnabled
      ? this.#nodes.find(node => node.preferred) || null
      : null
    // 优先最后一次连接的远程节点，没有或连不上再用本机节点（Web 为本机 daemon）。
    const selection = await startPreferredOrLocal<MostBoxMobileCore>({
      preferred,
      localConfig: this.#remoteOnly ? LOCAL_DAEMON_CONFIG : null,
      startRemote: async config => {
        const remote = new RemoteMostBoxCore(config, this.#identity)
        try {
          await remote.start()
          return remote
        } catch (error) {
          await remote.stop()
          throw error
        }
      },
      startLocal: async () => {
        if (this.#remoteOnly) {
          return this.#startRemoteCore(LOCAL_DAEMON_CONFIG)
        }
        await this.#local.start()
        return this.#local
      },
    })
    this.#fallbackFrom = selection.fallbackFrom
    await this.#activate(selection.node, selection.mode, selection.config)
  }

  async stop() {
    this.#started = false
    await this.#active.stop()
  }

  async connectRemote(input: RemoteNodeConfig) {
    if (!this.#remoteEnabled) {
      const error = new Error(
        'Remote nodes are unavailable in this product'
      ) as Error & { code?: string }
      error.code = 'REMOTE_DISABLED'
      throw error
    }
    this.#assertSwitchAllowed()
    const url = await resolveRemoteUrl(input.url)
    const config = { url, invite: input.invite.trim() }
    const remote = new RemoteMostBoxCore(config, this.#identity)
    try {
      await remote.start()
    } catch (error) {
      await remote.stop()
      throw error
    }
    await this.#activate(remote, 'remote', config)
    this.#fallbackFrom = ''
    this.#nodes = saveRemoteNode(this.#nodes, config)
    await saveRemoteNodes(this.#nodes)
    this.#emit()
  }

  async switchToLocal() {
    if (this.#remoteOnly) {
      const error = new Error(
        'The Web app requires a connection to an existing MostBox node'
      ) as Error & { code?: string }
      error.code = 'WEB_REMOTE_REQUIRED'
      throw error
    }
    this.#assertSwitchAllowed()
    if (this.#mode === 'local') return
    await this.#local.start()
    await this.#activate(this.#local, 'local', null)
    this.#fallbackFrom = ''
    this.#nodes = clearPreferredRemote(this.#nodes)
    await saveRemoteNodes(this.#nodes)
    this.#emit()
  }

  previewAddress(input: { username: string; password: string }) {
    return deriveMobileAddress(input.username, input.password, {
      deriveChatSeed: (username, password) =>
        this.#local.deriveChatSeed(username, password),
    })
  }

  async signIn(input: { username: string; password: string }) {
    this.#assertSwitchAllowed()
    const identity = await createMobileIdentity(
      input.username,
      input.password,
      {
        deriveChatSeed: (username, password) =>
          this.#local.deriveChatSeed(username, password),
      }
    )
    if (this.#mode === 'remote' && this.#remoteConfig) {
      const remote = new RemoteMostBoxCore(this.#remoteConfig, identity)
      try {
        await remote.start()
      } catch (error) {
        await remote.stop()
        throw error
      }
      await saveMobileIdentity(identity)
      this.#identity = identity
      await this.#activate(remote, 'remote', this.#remoteConfig)
    } else {
      await saveMobileIdentity(identity)
      this.#identity = identity
      this.#snapshot = this.#decorateSnapshot(this.#active.getSnapshot())
      this.#emit()
      void this.#registerAccountSync()
    }
    return identity
  }

  async changeDeviceCertTtl(input: { password: string; ttlMs: number }) {
    const current = this.#identity
    if (!current) throw new Error('Not signed in')
    this.#assertSwitchAllowed()
    const identity = await reissueMobileDeviceCert(current, input.password, {
      deriveChatSeed: (username, password) =>
        this.#local.deriveChatSeed(username, password),
      ttlMs: input.ttlMs,
    })
    if (this.#mode === 'remote' && this.#remoteConfig) {
      const remote = new RemoteMostBoxCore(this.#remoteConfig, identity)
      try {
        await remote.start()
      } catch (error) {
        await remote.stop()
        throw error
      }
      await saveMobileIdentity(identity)
      this.#identity = identity
      await this.#activate(remote, 'remote', this.#remoteConfig)
    } else {
      await saveMobileIdentity(identity)
      this.#identity = identity
      this.#snapshot = this.#decorateSnapshot(this.#active.getSnapshot())
      this.#emit()
    }
  }

  async signOut() {
    this.#assertSwitchAllowed()
    // 退出登录后节点不应继续持有同步密钥（尽力而为，失败不阻止退出）。
    if (this.#identity) {
      await this.#active
        .unregisterAccountSync(this.#identity.address)
        .catch(() => {})
    }
    await saveMobileIdentity(null)
    this.#identity = null
    if (this.#mode === 'remote' && this.#remoteConfig) {
      const remote = new RemoteMostBoxCore(this.#remoteConfig, null)
      try {
        await remote.start()
        await this.#activate(remote, 'remote', this.#remoteConfig)
      } catch (error) {
        await this.#activate(remote, 'remote', this.#remoteConfig)
        throw error
      }
    } else {
      this.#snapshot = this.#decorateSnapshot(this.#active.getSnapshot())
      this.#emit()
    }
  }

  getNodeHistory() {
    return buildNodeHistory(
      this.#nodes,
      this.#mode,
      this.#remoteConfig?.url || ''
    )
  }

  getIdentity() {
    return this.#identity
  }

  async getAccountSync(): Promise<AccountSyncInfo> {
    const identity = this.#identity
    const empty = { devices: 0, keepAllFiles: false, missingFiles: 0 }
    if (!identity) return { available: false, ...empty }
    try {
      const status = await this.#active.getAccountSyncStatus(identity.address)
      return { available: true, ...status }
    } catch {
      return { available: true, ...empty }
    }
  }

  async setKeepAllFiles(enabled: boolean) {
    const identity = this.#identity
    if (!identity) return
    await this.#active.registerAccountSync(identity, { keepAllFiles: enabled })
  }

  registerAccountSync(
    identity: MobileIdentity,
    options?: { keepAllFiles?: boolean }
  ) {
    return this.#active.registerAccountSync(identity, options)
  }

  unregisterAccountSync(address: string) {
    return this.#active.unregisterAccountSync(address)
  }

  getAccountSyncStatus(address: string) {
    return this.#active.getAccountSyncStatus(address)
  }

  /** 登录即同步：当前节点就是这个账号的一台设备。 */
  async #registerAccountSync() {
    const identity = this.#identity
    if (!identity) return
    await this.#active.registerAccountSync(identity).catch(() => {})
  }

  async #startRemoteCore(config: RemoteNodeConfig) {
    const remote = new RemoteMostBoxCore(config, this.#identity)
    try {
      await remote.start()
      return remote
    } catch (error) {
      await remote.stop()
      throw error
    }
  }

  runNativeScryptBenchmark() {
    return this.#local.runNativeScryptBenchmark()
  }

  /** DHT bootstrap of the built-in node; changes apply after an app restart. */
  getBootstrap() {
    return loadBootstrap()
  }

  setBootstrap(bootstrap: string[]) {
    return saveBootstrap(bootstrap)
  }

  /** Blind relay of the built-in node; changes apply after an app restart. */
  getRelayPublicKey() {
    return loadRelayPublicKey()
  }

  setRelayPublicKey(relayPublicKey: string) {
    return saveRelayPublicKey(relayPublicKey)
  }

  publishFile(input: PublishFileInput) {
    return this.#active.publishFile(input)
  }

  shareFolder(input: ShareFolderInput) {
    return this.#active.shareFolder(input)
  }

  downloadLink(input: DownloadLinkInput) {
    return this.#active.downloadLink(input)
  }

  inspectLink(input: InspectLinkInput) {
    if (!this.#active.inspectLink)
      return Promise.reject(
        new Error('Folder links are unavailable on this node')
      )
    return this.#active.inspectLink(input)
  }

  cancelDownload(input: CancelDownloadInput) {
    return this.#active.cancelDownload(input)
  }

  exportHolding(input: ExportHoldingInput) {
    return this.#active.exportHolding(input)
  }

  deleteHolding(input: DeleteHoldingInput) {
    return this.#active.deleteHolding(input)
  }

  createChannel(input: CreateChannelInput) {
    if (!this.#active.createChannel)
      return Promise.reject(new Error('Local chat is unavailable on this node'))
    return this.#active.createChannel(input)
  }

  listChannels(): Promise<MobileChannel[]> {
    if (!this.#active.listChannels)
      return Promise.resolve(this.#snapshot.channels || [])
    return this.#active.listChannels()
  }

  leaveChannel(input: LeaveChannelInput): Promise<void> {
    if (!this.#active.leaveChannel)
      return Promise.reject(
        new Error('Channel management is unavailable on this node')
      )
    return this.#active.leaveChannel(input)
  }

  setChannelRemark(input: SetChannelRemarkInput): Promise<void> {
    if (!this.#active.setChannelRemark)
      return Promise.reject(
        new Error('Channel management is unavailable on this node')
      )
    return this.#active.setChannelRemark(input)
  }

  setChannelPinned(input: SetChannelPinnedInput): Promise<void> {
    if (!this.#active.setChannelPinned)
      return Promise.reject(
        new Error('Channel management is unavailable on this node')
      )
    return this.#active.setChannelPinned(input)
  }

  getChannelMessages(
    channelName: string,
    options?: { limit?: number; offset?: number }
  ): Promise<MobileChannelMessage[]> {
    if (!this.#active.getChannelMessages) return Promise.resolve([])
    return this.#active.getChannelMessages(channelName, options)
  }

  getChannelMemberProfiles(channelName: string) {
    if (!this.#active.getChannelMemberProfiles)
      throw new Error('Member profiles unavailable')
    return this.#active.getChannelMemberProfiles(channelName)
  }

  async updateChannelMemberProfile(input: SendChannelMessageInput) {
    if (!this.#active.updateChannelMemberProfile)
      throw new Error('Member profiles unavailable')
    await this.#active.updateChannelMemberProfile(input)
  }

  async sendChannelPresence(input: ChannelPresenceInput) {
    await this.#active.sendChannelPresence?.(input)
  }

  // Voice signaling through the built-in node; a remote node uses /ws instead.
  async sendChannelVoice(input: SendChannelMessageInput) {
    if (!this.#active.sendChannelVoice)
      throw new Error('Voice signaling unavailable')
    await this.#active.sendChannelVoice(input)
  }

  subscribeChannelVoice(listener: ChannelVoiceListener) {
    return this.#active.subscribeChannelVoice?.(listener) || (() => {})
  }

  sendChannelMessage(
    input: SendChannelMessageInput
  ): Promise<MobileChannelMessage> {
    if (!this.#active.sendChannelMessage)
      return Promise.reject(new Error('Chat is unavailable on this node'))
    return this.#active.sendChannelMessage(input)
  }

  // Quick send for the signed-in account; only the built-in node has it.
  #quickSendTarget() {
    const address = this.#identity?.address
    if (!address) throw new Error('Sign in to use quick send')
    const core = this.#active
    if (!core.listQuickSend || !core.sendQuickSend || !core.deleteQuickSend) {
      throw new Error('Quick send is unavailable on this node')
    }
    return {
      address,
      core: core as Required<
        Pick<
          MostBoxMobileCore,
          'listQuickSend' | 'sendQuickSend' | 'deleteQuickSend'
        >
      >,
    }
  }

  async loadQuickSend(options: { before?: string | null } = {}) {
    const { address, core } = this.#quickSendTarget()
    return core.listQuickSend(address, options)
  }

  async postQuickSend(input: QuickSendInput) {
    const { address, core } = this.#quickSendTarget()
    return core.sendQuickSend(address, input)
  }

  async removeQuickSend(id: string) {
    const { address, core } = this.#quickSendTarget()
    await core.deleteQuickSend(address, id)
  }

  // Random-match Gomoku; only the built-in node has it.
  #gomokuTarget() {
    const core = this.#active
    if (
      !core.getGomoku ||
      !core.startGomoku ||
      !core.nextGomoku ||
      !core.leaveGomoku ||
      !core.sendGomokuMessage ||
      !core.playGomokuMove ||
      !core.blockGomoku ||
      !core.subscribeGomoku
    ) {
      throw new Error('Games are unavailable on this node')
    }
    return core as Required<
      Pick<
        MostBoxMobileCore,
        | 'getGomoku'
        | 'startGomoku'
        | 'nextGomoku'
        | 'leaveGomoku'
        | 'sendGomokuMessage'
        | 'playGomokuMove'
        | 'blockGomoku'
        | 'subscribeGomoku'
      >
    >
  }

  async getGomoku() {
    return this.#gomokuTarget().getGomoku()
  }

  async startGomoku(mode: GomokuMode) {
    return this.#gomokuTarget().startGomoku(mode)
  }

  async nextGomoku(mode?: GomokuMode) {
    return this.#gomokuTarget().nextGomoku(mode)
  }

  async leaveGomoku() {
    return this.#gomokuTarget().leaveGomoku()
  }

  async sendGomokuMessage(text: string) {
    return this.#gomokuTarget().sendGomokuMessage(text)
  }

  async playGomokuMove(cell: number) {
    return this.#gomokuTarget().playGomokuMove(cell)
  }

  async blockGomoku() {
    return this.#gomokuTarget().blockGomoku()
  }

  subscribeGomoku(listener: GomokuListener) {
    return this.#gomokuTarget().subscribeGomoku(listener)
  }

  getSnapshot() {
    return this.#clone(this.#snapshot)
  }

  subscribe(listener: CoreListener) {
    this.#listeners.add(listener)
    listener(this.getSnapshot())
    return () => this.#listeners.delete(listener)
  }

  async #activate(
    next: MostBoxMobileCore,
    mode: 'local' | 'remote',
    config: RemoteNodeConfig | null
  ) {
    const previous = this.#active
    this.#activeUnsubscribe?.()
    this.#active = next
    this.#mode = mode
    this.#remoteConfig = config
    this.#subscribeActive()
    if (previous !== next) await previous.stop()
    this.#snapshot = this.#decorateSnapshot(next.getSnapshot())
    this.#emit()
    void this.#registerAccountSync()
  }

  #subscribeActive() {
    this.#activeUnsubscribe?.()
    this.#activeUnsubscribe = this.#active.subscribe(snapshot => {
      this.#snapshot = this.#decorateSnapshot(snapshot)
      this.#emit()
    })
  }

  #decorateSnapshot(snapshot: MobileCoreSnapshot): MobileCoreSnapshot {
    return {
      ...this.#clone(snapshot),
      node: {
        ...snapshot.node,
        mode: this.#mode,
        endpoint: this.#mode === 'remote' ? this.#remoteConfig?.url || '' : '',
        authenticated:
          this.#mode === 'local' ? true : snapshot.node.authenticated === true,
        userAddress: this.#identity?.address || '',
        username: this.#identity?.username || '',
        deviceCertExpiresAt: this.#identity
          ? readDeviceCertExpiry(this.#identity.device.cert)
          : 0,
        deviceCertRenewAt: this.#identity
          ? deviceCertRenewAt(this.#identity.device.cert)
          : 0,
        fallbackFrom: this.#fallbackFrom,
      },
    }
  }

  #assertSwitchAllowed() {
    if (hasActiveTransfers(this.#snapshot)) {
      throw new Error(
        'Finish or cancel active transfers before switching nodes'
      )
    }
  }

  #emit() {
    const snapshot = this.getSnapshot()
    for (const listener of this.#listeners) listener(snapshot)
  }

  #clone(snapshot: MobileCoreSnapshot): MobileCoreSnapshot {
    return {
      node: { ...snapshot.node },
      holdings: snapshot.holdings.map(item => ({ ...item })),
      transfers: snapshot.transfers.map(item => ({ ...item })),
      channels: (snapshot.channels || []).map(item => ({
        ...item,
        writerCoreKeys: [...item.writerCoreKeys],
      })),
      channelMessages: Object.fromEntries(
        Object.entries(snapshot.channelMessages || {}).map(([key, items]) => [
          key,
          items.map(item => ({
            ...item,
            attachment: item.attachment ? { ...item.attachment } : undefined,
          })),
        ])
      ),
      channelPresence: Object.fromEntries(
        Object.entries(snapshot.channelPresence || {}).map(([key, items]) => [
          key,
          items.map(item => ({ ...item })),
        ])
      ),
      quickSendRevision: snapshot.quickSendRevision,
      logs: snapshot.logs.map(item => ({ ...item })),
    }
  }
}
