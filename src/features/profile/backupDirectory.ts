/**
 * 备份目录（数据自管设计稿 §4.3）：选中的文件夹下建一个子目录，
 * `account.txt` 为加密的备份 v2，`files/<cid>` 为文件原始字节。
 * 字节恢复时由节点重算 CID，这里不做任何内容判断。
 */

export const BACKUP_ACCOUNT_FILE = 'account.txt'
export const BACKUP_FILES_DIR = 'files'

type DirectoryPickerWindow = Window & {
  showDirectoryPicker?: (options?: {
    mode?: 'read' | 'readwrite'
  }) => Promise<FileSystemDirectoryHandle>
}

export type BackupFileRef = { cid: string; size?: number }

export type BackupDirectoryExport = {
  included: number
  skipped: number
  bytes: number
}

export function supportsBackupDirectory() {
  return (
    typeof window !== 'undefined' &&
    typeof (window as DirectoryPickerWindow).showDirectoryPicker === 'function'
  )
}

export async function pickBackupDirectory(mode: 'read' | 'readwrite') {
  const picker = (window as DirectoryPickerWindow).showDirectoryPicker
  if (!picker) throw new Error('Directory picker is not supported')
  try {
    return await picker({ mode })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return null
    throw err
  }
}

/** 只收单个文件 CID；集合（目录 CID）的字节由其成员文件承载。 */
export function listBackupFiles(files: unknown[] | undefined): BackupFileRef[] {
  const seen = new Set<string>()
  const result: BackupFileRef[] = []
  for (const item of Array.isArray(files) ? files : []) {
    const record = item as { cid?: unknown; kind?: unknown; size?: unknown }
    const cid = typeof record?.cid === 'string' ? record.cid : ''
    if (!/^[a-z0-9]+$/i.test(cid) || seen.has(cid)) continue
    if ((record.kind || 'file') !== 'file') continue
    seen.add(cid)
    result.push({ cid, size: Number(record.size) || undefined })
  }
  return result
}

export async function writeBackupDirectory(
  parent: FileSystemDirectoryHandle,
  folderName: string,
  files: BackupFileRef[],
  fetchFile: (cid: string) => Promise<ReadableStream<Uint8Array> | null>,
  buildAccountText: (result: BackupDirectoryExport) => string
): Promise<BackupDirectoryExport> {
  const root = await parent.getDirectoryHandle(folderName, { create: true })
  const filesDir = await root.getDirectoryHandle(BACKUP_FILES_DIR, {
    create: true,
  })
  const result: BackupDirectoryExport = { included: 0, skipped: 0, bytes: 0 }
  for (const file of files) {
    const stream = await fetchFile(file.cid).catch(() => null)
    if (!stream) {
      result.skipped += 1
      continue
    }
    const handle = await filesDir.getFileHandle(file.cid, { create: true })
    const writable = await handle.createWritable()
    let bytes = 0
    const counter = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        bytes += chunk.byteLength
        controller.enqueue(chunk)
      },
    })
    try {
      await stream.pipeThrough(counter).pipeTo(writable)
    } catch {
      await filesDir.removeEntry(file.cid).catch(() => {})
      result.skipped += 1
      continue
    }
    result.included += 1
    result.bytes += bytes
  }
  // 账号文件最后写，摘要才包含真实的文件计数。
  const accountHandle = await root.getFileHandle(BACKUP_ACCOUNT_FILE, {
    create: true,
  })
  const accountWritable = await accountHandle.createWritable()
  await accountWritable.write(buildAccountText(result))
  await accountWritable.close()
  return result
}

export async function readBackupAccountText(root: FileSystemDirectoryHandle) {
  const handle = await root.getFileHandle(BACKUP_ACCOUNT_FILE)
  return (await handle.getFile()).text()
}

/** 备份目录中某个 CID 的文件；没有则返回 null。 */
export async function readBackupFile(
  root: FileSystemDirectoryHandle,
  cid: string
) {
  try {
    const filesDir = await root.getDirectoryHandle(BACKUP_FILES_DIR)
    const handle = await filesDir.getFileHandle(cid)
    return await handle.getFile()
  } catch {
    return null
  }
}
