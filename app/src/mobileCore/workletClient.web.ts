import { deriveChatSeedJs } from '../remoteNode/chatIdentity'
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
  MobileCoreSnapshot,
  MobileTransfer,
  PublishFileInput,
  ShareFolderInput,
  ShareFolderResult,
} from './types'

type BareWorkletMostBoxCoreOptions = {
  bundle: string | Uint8Array
  storagePath: string
}

const WEB_REMOTE_REQUIRED =
  'The Web app requires a connection to an existing MostBox node'

function createRemoteRequiredError() {
  const error = new Error(WEB_REMOTE_REQUIRED) as Error & { code?: string }
  error.code = 'WEB_REMOTE_REQUIRED'
  return error
}

export class BareWorkletMostBoxCore {
  /** Web build: no Bare core, so derive the v2 chat seed with ethers. */
  deriveChatSeed(username: string, password: string) {
    return deriveChatSeedJs(username, password)
  }

  #listeners = new Set<CoreListener>()
  #snapshot: MobileCoreSnapshot

  constructor(options: BareWorkletMostBoxCoreOptions) {
    this.#snapshot = {
      node: {
        status: 'idle',
        peerCount: 0,
        storagePath: options.storagePath,
        error: '',
      },
      holdings: [],
      transfers: [],
      logs: [],
    }
  }

  async start() {
    this.#snapshot.node.status = 'error'
    this.#snapshot.node.error = WEB_REMOTE_REQUIRED
    this.#emit()
  }

  async stop() {
    this.#snapshot.node.status = 'idle'
    this.#emit()
  }

  async publishFile(_input: PublishFileInput): Promise<MobileTransfer> {
    throw createRemoteRequiredError()
  }

  async shareFolder(_input: ShareFolderInput): Promise<ShareFolderResult> {
    throw createRemoteRequiredError()
  }

  async downloadLink(_input: DownloadLinkInput): Promise<MobileTransfer> {
    throw createRemoteRequiredError()
  }

  async cancelDownload(
    _input: CancelDownloadInput
  ): Promise<CancelDownloadResult> {
    throw createRemoteRequiredError()
  }

  async exportHolding(
    _input: ExportHoldingInput
  ): Promise<ExportHoldingResult> {
    throw createRemoteRequiredError()
  }

  async deleteHolding(
    _input: DeleteHoldingInput
  ): Promise<DeleteHoldingResult> {
    throw createRemoteRequiredError()
  }

  async moveFiles(_input: MoveFilesInput): Promise<void> {
    throw createRemoteRequiredError()
  }

  async renameFolder(_input: RenameFolderInput): Promise<void> {
    throw createRemoteRequiredError()
  }

  async setStarred(_input: SetStarredInput): Promise<void> {
    throw createRemoteRequiredError()
  }

  getSnapshot() {
    return this.#clone()
  }

  subscribe(listener: CoreListener) {
    this.#listeners.add(listener)
    listener(this.#clone())
    return () => this.#listeners.delete(listener)
  }

  #emit() {
    const snapshot = this.#clone()
    for (const listener of this.#listeners) listener(snapshot)
  }

  #clone(): MobileCoreSnapshot {
    return {
      node: { ...this.#snapshot.node },
      holdings: [],
      transfers: [],
      logs: [],
    }
  }
}
