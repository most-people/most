import { buildMostLink } from '../mobileCore/protocol'
import type {
  FolderFile,
  MobileHolding,
  MobileTransfer,
  QuickSendItem,
  QuickSendPage,
  TransferStatus,
} from '../mobileCore/types'

export type JsonRecord = Record<string, unknown>

export function asRecord(value: unknown): JsonRecord {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonRecord)
    : {}
}

export function readString(value: JsonRecord, key: string) {
  return typeof value[key] === 'string' ? String(value[key]) : ''
}

export function readNumber(value: JsonRecord, key: string) {
  const number = Number(value[key])
  return Number.isFinite(number) ? number : 0
}

/** `folder/name (n).ext`, for a name the library already uses; 0 keeps it. */
export function numberFileName(fileName: string, n: number) {
  if (n === 0) return fileName
  const base = fileName.lastIndexOf('/') + 1
  const dot = fileName.lastIndexOf('.')
  const end = dot > base ? dot : fileName.length
  return `${fileName.slice(0, end)} (${n})${fileName.slice(end)}`
}

/** One page of `GET /api/send`; null when the node answered anything else. */
export function normalizeQuickSendPage(value: unknown): QuickSendPage | null {
  const record = asRecord(value)
  if (!Array.isArray(record.items)) return null
  return {
    items: record.items as QuickSendItem[],
    nextBefore: readString(record, 'nextBefore') || null,
  }
}

/**
 * Files the node received by itself: it holds them, but the file list read
 * earlier does not have them yet.
 */
export function findUnlistedQuickSendFiles(
  items: QuickSendItem[],
  holdings: MobileHolding[]
) {
  const listed = new Set(holdings.map(holding => holding.cid))
  return items.flatMap(item =>
    item.cid &&
    item.localAvailable === true &&
    item.receiving !== true &&
    !listed.has(item.cid)
      ? [item.cid]
      : []
  )
}

export function normalizeRemoteTransferStatus(status: string): TransferStatus {
  if (status === 'starting') return 'queued'
  if (
    status === 'connecting' ||
    status === 'finding-peers' ||
    status === 'downloading' ||
    status === 'verifying' ||
    status === 'cancelling'
  ) {
    return 'running'
  }
  return 'running'
}

function getRemoteTransferMessage(status: string, fallback: string) {
  const messages: Record<string, string> = {
    starting: 'Starting remote download',
    connecting: 'Connecting to CID topic',
    'finding-peers': 'Finding peers',
    downloading: 'Downloading file',
    verifying: 'Verifying CID',
    cancelling: 'Cancelling remote download',
  }
  return messages[status] || fallback
}

export function normalizeRemoteHolding(value: unknown): MobileHolding | null {
  const record = asRecord(value)
  const cid = readString(record, 'cid')
  const fileName = readString(record, 'fileName')
  if (!cid || !fileName) return null
  const seedStatus = readString(record, 'seedStatus')
  const kind =
    readString(record, 'kind') === 'collection' ? 'collection' : 'file'
  return {
    cid,
    fileName,
    kind,
    ...(record.folderShare === true ? { folderShare: true } : {}),
    ...(kind === 'collection'
      ? {
          fileCount: readNumber(record, 'fileCount'),
        }
      : {}),
    size: readNumber(record, 'size') || readNumber(record, 'holdingSize'),
    status:
      seedStatus === 'queued' ||
      seedStatus === 'joining' ||
      seedStatus === 'active' ||
      seedStatus === 'paused' ||
      seedStatus === 'error'
        ? seedStatus
        : 'queued',
    topicJoined: record.joined === true,
    peerCount: readNumber(record, 'peerCount'),
    source:
      readString(record, 'source') === 'downloaded'
        ? 'downloaded'
        : 'published',
    shareLink: readString(record, 'link') || buildMostLink(cid, fileName),
    starred: record.starred === true,
    ...(typeof record.localAvailable === 'boolean'
      ? { localAvailable: record.localAvailable }
      : {}),
  }
}

export function normalizeRemoteDownloadTask(
  value: unknown
): MobileTransfer | null {
  const record = asRecord(value)
  const id = readString(record, 'taskId')
  if (!id) return null
  return {
    id,
    kind: 'download',
    status: normalizeRemoteTransferStatus(readString(record, 'status')),
    fileName: readString(record, 'fileName') || readString(record, 'cid'),
    cid: readString(record, 'cid') || undefined,
    progress: readNumber(record, 'progress'),
    message: getRemoteTransferMessage(
      readString(record, 'status'),
      'Downloading file'
    ),
  }
}

/** The file list of a folder; null when the node reports a single file. */
export function normalizeFolderFiles(value: unknown): FolderFile[] | null {
  const record = asRecord(value)
  if (readString(record, 'kind') !== 'collection') return null
  const files: FolderFile[] = []
  for (const item of Array.isArray(record.files) ? record.files : []) {
    const file = asRecord(item)
    const path = readString(file, 'path')
    const cid = readString(file, 'cid')
    if (!path || !cid) continue
    files.push({
      path,
      cid,
      size: readNumber(file, 'size'),
      // A node may serve several accounts: only a file in this account's own
      // library is one the user already has. Older nodes do not tell.
      localAvailable: (file.alreadyExists ?? file.localAvailable) === true,
    })
  }
  return files
}

function readUnavailablePaths(data: JsonRecord) {
  return (Array.isArray(data.unavailableFiles) ? data.unavailableFiles : [])
    .map(item => readString(asRecord(item), 'path'))
    .filter(Boolean)
}

export function applyRemoteDownloadEvent(
  transfer: MobileTransfer,
  event: string,
  data: JsonRecord
) {
  const next = { ...transfer }
  if (event === 'download:status' || event === 'download:progress') {
    const status = readString(data, 'status')
    next.status = 'running'
    next.message = getRemoteTransferMessage(status, next.message)
    if (typeof data.percent === 'number') next.progress = data.percent
    return next
  }
  if (event === 'download:success') {
    const unavailablePaths = readUnavailablePaths(data)
    if (unavailablePaths.length > 0) {
      next.unavailablePaths = unavailablePaths
      if (readNumber(data, 'downloadedFileCount') === 0) {
        next.status = 'failed'
        next.message = 'No online seed was found for this CID'
        return next
      }
      next.status = 'completed'
      next.progress = 100
      next.message = 'Downloaded without files that have no online seed'
      return next
    }
    next.status = 'completed'
    next.progress = 100
    next.message = 'Downloaded and seeding on remote node'
    return next
  }
  if (event === 'download:error' || event === 'download:cancelled') {
    next.status = 'failed'
    next.message = readString(data, 'error') || 'Download cancelled'
  }
  return next
}
