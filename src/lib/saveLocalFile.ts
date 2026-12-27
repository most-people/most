type SaveFileWritable = {
  write: (data: Uint8Array<ArrayBuffer>) => Promise<void> | void
  close: () => Promise<void> | void
  abort?: () => Promise<void> | void
}

type SaveFileHandle = {
  createWritable: () => Promise<SaveFileWritable>
  getFile?: () => Promise<{ size: number }>
  remove?: () => Promise<void>
}

type SaveFilePicker = (options: {
  suggestedName: string
}) => Promise<SaveFileHandle>

type FetchFile = (
  input: RequestInfo | URL,
  init?: RequestInit
) => Promise<Response>

type ObjectUrlApi = Pick<typeof URL, 'createObjectURL' | 'revokeObjectURL'>

type DownloadDocument = Pick<Document, 'createElement'> & {
  body: Pick<Document['body'], 'appendChild' | 'removeChild'>
}

type SaveFileToLocalResult = {
  method: 'picker' | 'download'
}

export type SaveProgress = {
  loadedBytes: number
  /** 0 when the node did not report the size. */
  totalBytes: number
}

export type SaveFileToLocalOptions = {
  cid: string
  fileName: string
  getFileDownloadUrl: (cid: string) => string
  loadFailedMessage?: string
  getRequestHeaders?: (
    method: string,
    path: string
  ) => Promise<Record<string, string>>
  fetchFile?: FetchFile
  showSaveFilePicker?: SaveFilePicker | null
  documentRef?: DownloadDocument
  urlApi?: ObjectUrlApi
  signal?: AbortSignal
  onProgress?: (progress: SaveProgress) => void
}

// Without a save picker the file is collected as Blob parts: browsers can
// move those to disk, unlike plain arrays.
const BLOB_PART_BYTES = 8 * 1024 * 1024
// The browser may ask the user before it starts reading the Blob URL.
const OBJECT_URL_LIFETIME_MS = 60_000

function getDefaultFetchFile(): FetchFile {
  if (typeof fetch !== 'function') {
    throw new Error('Browser fetch unavailable')
  }
  return fetch.bind(globalThis)
}

function getDefaultSaveFilePicker(): SaveFilePicker | null {
  // Browsers expose the picker in frames where they disallow calling it.
  if (typeof window !== 'undefined' && window.top !== window) {
    try {
      if (window.top?.location.origin !== window.location.origin) return null
    } catch {
      return null
    }
  }

  const picker = (
    globalThis as unknown as { showSaveFilePicker?: SaveFilePicker }
  ).showSaveFilePicker
  return typeof picker === 'function' ? picker.bind(globalThis) : null
}

function getDefaultDocument(): DownloadDocument {
  const doc = (globalThis as unknown as { document?: Document }).document
  if (!doc?.body || typeof doc.createElement !== 'function') {
    throw new Error('Browser download unavailable')
  }
  return doc
}

function getLocalSaveFileName(fileName: string) {
  const normalized = String(fileName || '').replace(/\\/g, '/')
  return normalized.split('/').filter(Boolean).pop() || 'download'
}

async function fetchLocalFile({
  cid,
  getFileDownloadUrl,
  loadFailedMessage,
  getRequestHeaders,
  fetchFile,
  signal,
}: SaveFileToLocalOptions) {
  const requestPath = `/api/files/${cid}/download`
  const headers = getRequestHeaders
    ? await getRequestHeaders('GET', requestPath)
    : {}
  const res = await (fetchFile || getDefaultFetchFile())(
    getFileDownloadUrl(cid),
    { headers, signal }
  )

  if (!res.ok || !res.body) {
    throw new Error(loadFailedMessage || 'Failed to get file')
  }

  return res
}

async function readFileChunks(
  options: SaveFileToLocalOptions,
  onChunk: (chunk: Uint8Array<ArrayBuffer>) => Promise<void> | void
) {
  const { loadFailedMessage, onProgress, signal } = options
  const res = await fetchLocalFile(options)
  const totalBytes = Number(res.headers.get('content-length')) || 0
  const reader = res.body!.getReader()
  let loadedBytes = 0
  onProgress?.({ loadedBytes, totalBytes })

  try {
    for (;;) {
      signal?.throwIfAborted()
      const { done, value } = await reader.read()
      if (done) break
      await onChunk(value)
      loadedBytes += value.byteLength
      onProgress?.({ loadedBytes, totalBytes })
    }
  } catch (err) {
    await reader.cancel().catch(() => {})
    throw err
  }

  if (totalBytes > 0 && loadedBytes !== totalBytes) {
    throw new Error(loadFailedMessage || 'Failed to get file')
  }
}

/** The picker leaves an empty file behind; never touch one with content. */
async function removeEmptyFile(handle: SaveFileHandle) {
  try {
    if (!handle.getFile || !handle.remove) return
    if ((await handle.getFile()).size === 0) await handle.remove()
  } catch {}
}

async function saveWithPicker(
  picker: SaveFilePicker,
  fileName: string,
  options: SaveFileToLocalOptions
) {
  // Ask first: browsers only allow the picker within seconds of the click,
  // so it cannot wait for the download.
  const handle = await picker({ suggestedName: fileName })
  let writable: SaveFileWritable | null = null
  try {
    writable = await handle.createWritable()
    const target = writable
    await readFileChunks(options, chunk => target.write(chunk))
    await writable.close()
  } catch (err) {
    // Aborting drops what was written and keeps a file being replaced.
    try {
      await writable?.abort?.()
    } catch {}
    await removeEmptyFile(handle)
    throw err
  }
}

async function readFileBlob(options: SaveFileToLocalOptions) {
  const parts: Blob[] = []
  let pending: Uint8Array<ArrayBuffer>[] = []
  let pendingBytes = 0
  await readFileChunks(options, chunk => {
    pending.push(chunk)
    pendingBytes += chunk.byteLength
    if (pendingBytes < BLOB_PART_BYTES) return
    parts.push(new Blob(pending))
    pending = []
    pendingBytes = 0
  })
  return new Blob([...parts, ...pending])
}

function downloadWithAnchor(
  documentRef: DownloadDocument,
  urlApi: ObjectUrlApi,
  fileName: string,
  blob: Blob
) {
  const url = urlApi.createObjectURL(blob)
  let anchor: HTMLAnchorElement | null = null
  let appended = false

  try {
    anchor = documentRef.createElement('a')
    anchor.href = url
    anchor.download = fileName
    documentRef.body.appendChild(anchor)
    appended = true
    anchor.click()
  } finally {
    if (anchor && appended) {
      documentRef.body.removeChild(anchor)
    }
    const timer = setTimeout(
      () => urlApi.revokeObjectURL(url),
      OBJECT_URL_LIFETIME_MS
    )
    // Node test runner: do not wait for this timer.
    ;(timer as { unref?: () => void }).unref?.()
  }
}

export async function saveFileToLocal(
  options: SaveFileToLocalOptions
): Promise<SaveFileToLocalResult> {
  const fileName = getLocalSaveFileName(options.fileName)
  const picker =
    options.showSaveFilePicker === undefined
      ? getDefaultSaveFilePicker()
      : options.showSaveFilePicker

  if (picker) {
    await saveWithPicker(picker, fileName, options)
    return { method: 'picker' }
  }

  downloadWithAnchor(
    options.documentRef || getDefaultDocument(),
    options.urlApi || URL,
    fileName,
    await readFileBlob(options)
  )
  return { method: 'download' }
}
