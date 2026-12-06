import type {
  AccountSyncInfo,
  CancelDownloadInput,
  CancelP2PPingInput,
  CoreListener,
  DeleteHoldingInput,
  DownloadLinkInput,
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
  RemoteNodeConfig,
  ShareFolderInput,
  StartP2PPingInput,
  MobileAccountBackup,
  MobileBackupImportResult,
} from './types'
import { BareWorkletMostBoxCore } from './workletClient'
import { RemoteMostBoxCore } from '../remoteNode/remoteCore'
import {
  buildNodeHistory,
  clearPreferredRemote,
  isLoopbackNodeUrl,
  saveRemoteNode,
  setRemoteAccountSync,
  type StoredRemoteNode,
} from '../remoteNode/connectionHistory'
import {
  createMobileIdentity,
  deriveVerifiedChatSeed,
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
import { decryptBackupText, encryptBackupText } from '../backup/backupCrypto'
import { isSnapshotDue } from '../backup/backupSnapshot'
import {
  exportBackupFiles,
  listBackupFiles,
  restoreBackupFiles,
  type BackupDirectorySource,
  type BackupDirectoryTarget,
} from '../backup/backupFiles'
import {
  loadBackupSnapshot,
  saveBackupSnapshot,
} from '../backup/backupSnapshotStorage'

// How often to check whether the remote-mode snapshot is due.
const SNAPSHOT_CHECK_MS = 30 * 60 * 1000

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
  #snapshotTimer: ReturnType<typeof setInterval> | null = null
  #snapshotRunning = false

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
    this.#snapshotTimer = setInterval(
      () => void this.#saveRemoteSnapshotIfDue(),
      SNAPSHOT_CHECK_MS
    )
  }

  async stop() {
    this.#started = false
    if (this.#snapshotTimer) clearInterval(this.#snapshotTimer)
    this.#snapshotTimer = null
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
    await this.#remoteCore()
      ?.unregisterAccountSync()
      .catch(() => {})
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
    const remote = this.#remoteCore()
    const url = this.#remoteConfig?.url || ''
    if (!remote || !this.#identity) {
      return { available: false, automatic: false, enabled: false, devices: 0 }
    }
    const automatic = isLoopbackNodeUrl(url)
    const enabled = this.#isAccountSyncAllowed()
    let devices = 0
    if (enabled) {
      try {
        devices = (await remote.getAccountSyncStatus()).devices
      } catch {}
    }
    return { available: true, automatic, enabled, devices }
  }

  /** 远程节点必须经用户明确开启才会收到同步密钥；关闭会从节点删除它。 */
  async setAccountSync(enabled: boolean): Promise<AccountSyncInfo> {
    const remote = this.#remoteCore()
    const url = this.#remoteConfig?.url || ''
    if (!remote || !this.#identity || isLoopbackNodeUrl(url)) {
      return this.getAccountSync()
    }
    if (enabled) await remote.registerAccountSync()
    else await remote.unregisterAccountSync()
    this.#nodes = setRemoteAccountSync(this.#nodes, url, enabled)
    await saveRemoteNodes(this.#nodes)
    return this.getAccountSync()
  }

  #remoteCore() {
    return this.#mode === 'remote' && this.#active instanceof RemoteMostBoxCore
      ? this.#active
      : null
  }

  #isAccountSyncAllowed() {
    const url = this.#remoteConfig?.url || ''
    return (
      isLoopbackNodeUrl(url) ||
      this.#nodes.some(node => node.url === url && node.accountSync)
    )
  }

  async #registerAccountSyncIfAllowed() {
    const remote = this.#remoteCore()
    if (!remote || !this.#identity || !this.#isAccountSyncAllowed()) return
    await remote.registerAccountSync().catch(() => {})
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

  startP2PPing(input: StartP2PPingInput) {
    return this.#active.startP2PPing(input)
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

  async #backupSeed(password: string) {
    const identity = this.#identity
    if (!identity) throw new Error('Not signed in')
    const seed = await deriveVerifiedChatSeed(identity, password, (u, p) =>
      this.#local.deriveChatSeed(u, p)
    )
    return { identity, seed }
  }

  /** Backup of the active node, encrypted like the web client's file. */
  async exportEncryptedBackup(password: string) {
    const { identity, seed } = await this.#backupSeed(password)
    if (!this.#active.exportBackup) throw new Error('Backup is not supported')
    const backup = await this.#active.exportBackup(identity.address)
    return {
      content: encryptBackupText(JSON.stringify(backup), seed),
      summary: backup.summary,
    }
  }

  /**
   * Backup folder with file bytes (docs/data-custody-design.md §4.3). Files
   * this node cannot read are skipped and counted; account.txt goes last so
   * its summary carries the real counts.
   */
  async exportBackupDirectory(password: string, target: BackupDirectoryTarget) {
    const { identity, seed } = await this.#backupSeed(password)
    if (!this.#active.exportBackup) throw new Error('Backup is not supported')
    const backup = await this.#active.exportBackup(identity.address)
    const files = await exportBackupFiles(
      listBackupFiles(backup.files),
      async file => {
        const exported = await this.#active.exportHolding({
          cid: file.cid,
          fileName: file.fileName,
        })
        const uri = exported.filePath.startsWith('file://')
          ? exported.filePath
          : `file://${exported.filePath}`
        return { uri, size: exported.size }
      },
      target
    )
    const summary = {
      ...backup.summary,
      fileBytesIncluded: files.included > 0,
      filesIncluded: files.included,
      filesSkipped: files.skipped,
      fileBytes: files.bytes,
    }
    await target.writeAccount(
      encryptBackupText(JSON.stringify({ ...backup, summary }), seed)
    )
    return { summary: backup.summary, files }
  }

  /** Restores account.txt, then each files/<cid> through a CID check. */
  async importBackupDirectory(password: string, source: BackupDirectorySource) {
    const content = await source.readAccount()
    const { backup, result } = await this.#importEncrypted(password, content)
    const restoreFile = this.#active.restoreBackupFile?.bind(this.#active)
    if (!restoreFile) throw new Error('Backup is not supported')
    const files = await restoreBackupFiles(
      listBackupFiles(backup.files),
      source,
      (file, uri) => restoreFile({ ...file, uri })
    )
    return { result, files }
  }

  async importEncryptedBackup(
    password: string,
    content: string
  ): Promise<MobileBackupImportResult> {
    return (await this.#importEncrypted(password, content)).result
  }

  async #importEncrypted(password: string, content: string) {
    const { identity, seed } = await this.#backupSeed(password)
    if (!this.#active.importBackup) throw new Error('Backup is not supported')
    const text = decryptBackupText(content, seed)
    if (text === null) {
      const error = new Error('Cannot decrypt this backup') as Error & {
        code?: string
      }
      error.code = 'BACKUP_DECRYPT_FAILED'
      throw error
    }
    const backup = JSON.parse(text) as MobileAccountBackup
    const result = await this.#active.importBackup(identity.address, backup)
    return { backup, result }
  }

  cancelP2PPing(input: CancelP2PPingInput = {}) {
    return this.#active.cancelP2PPing(input)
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

  sendChannelMessage(
    input: SendChannelMessageInput
  ): Promise<MobileChannelMessage> {
    if (!this.#active.sendChannelMessage)
      return Promise.reject(new Error('Chat is unavailable on this node'))
    return this.#active.sendChannelMessage(input)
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
    void this.#registerAccountSyncIfAllowed()
    void this.#saveRemoteSnapshotIfDue()
  }

  /**
   * Remote mode keeps a backup v2 snapshot on the device, so the user still
   * holds their groups and history if the remote node disappears
   * (docs/data-custody-design.md §4.2). Failures are retried on the next check.
   */
  async #saveRemoteSnapshotIfDue() {
    const identity = this.#identity
    const active = this.#active
    if (this.#snapshotRunning || this.#mode !== 'remote' || !identity) return
    if (!active.exportBackup) return
    this.#snapshotRunning = true
    try {
      const existing = await loadBackupSnapshot(identity.address)
      if (!isSnapshotDue(existing?.savedAt, Date.now())) return
      const backup = await active.exportBackup(identity.address)
      await saveBackupSnapshot({
        savedAt: Date.now(),
        nodeUrl: this.#remoteConfig?.url || '',
        backup,
      })
    } catch {
      // Next check retries; the previous snapshot stays in place.
    } finally {
      this.#snapshotRunning = false
    }
  }

  async getBackupSnapshot() {
    const identity = this.#identity
    if (!identity) return null
    const snapshot = await loadBackupSnapshot(identity.address)
    return snapshot
      ? {
          savedAt: snapshot.savedAt,
          nodeUrl: snapshot.nodeUrl,
          summary: snapshot.backup.summary,
        }
      : null
  }

  /** Restores the on-device snapshot into the active node. */
  async restoreBackupSnapshot(): Promise<MobileBackupImportResult> {
    const identity = this.#identity
    if (!identity) throw new Error('Not signed in')
    if (!this.#active.importBackup) throw new Error('Backup is not supported')
    const snapshot = await loadBackupSnapshot(identity.address)
    if (!snapshot) throw new Error('No backup snapshot on this device')
    return this.#active.importBackup(identity.address, snapshot.backup)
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
      p2pPing: snapshot.p2pPing
        ? {
            ...snapshot.p2pPing,
            directions: {
              hostToJoin: { ...snapshot.p2pPing.directions.hostToJoin },
              joinToHost: { ...snapshot.p2pPing.directions.joinToHost },
            },
          }
        : null,
      logs: snapshot.logs.map(item => ({ ...item })),
    }
  }
}
