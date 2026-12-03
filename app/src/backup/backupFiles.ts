/**
 * File bytes in a backup folder (docs/data-custody-design.md §4.3), same layout
 * as the web client: `account.txt` (encrypted backup v2) and `files/<cid>`.
 * Bytes are checked by CID in the core on restore, never here.
 */

export type BackupFileRef = { cid: string; fileName: string }

export type BackupDirectoryTarget = {
  writeFile: (cid: string, localUri: string) => Promise<void>
  writeAccount: (text: string) => Promise<void>
}

export type BackupDirectorySource = {
  readAccount: () => Promise<string>
  /** Local `file://` URI of `files/<cid>`, or null when the folder lacks it. */
  fileUri: (cid: string) => Promise<string | null>
}

export type BackupFilesExport = {
  included: number
  skipped: number
  bytes: number
}

export type BackupFileOutcome = 'restored' | 'present'

export type BackupFilesRestore = {
  restored: number
  present: number
  rejected: number
  missing: number
}

/** Single-file CIDs only; collections are carried by their member files. */
export function listBackupFiles(files: unknown): BackupFileRef[] {
  const seen = new Set<string>()
  const result: BackupFileRef[] = []
  for (const item of Array.isArray(files) ? files : []) {
    const record = item as { cid?: unknown; kind?: unknown; fileName?: unknown }
    const cid = typeof record?.cid === 'string' ? record.cid : ''
    if (!/^[a-z0-9]+$/i.test(cid) || seen.has(cid)) continue
    if ((record.kind || 'file') !== 'file') continue
    seen.add(cid)
    result.push({
      cid,
      fileName: typeof record.fileName === 'string' ? record.fileName : cid,
    })
  }
  return result
}

export async function exportBackupFiles(
  files: BackupFileRef[],
  readLocal: (file: BackupFileRef) => Promise<{ uri: string; size: number }>,
  target: BackupDirectoryTarget
): Promise<BackupFilesExport> {
  const result: BackupFilesExport = { included: 0, skipped: 0, bytes: 0 }
  for (const file of files) {
    try {
      const local = await readLocal(file)
      await target.writeFile(file.cid, local.uri)
      result.included += 1
      result.bytes += local.size
    } catch {
      result.skipped += 1
    }
  }
  return result
}

export async function restoreBackupFiles(
  files: BackupFileRef[],
  source: BackupDirectorySource,
  restore: (file: BackupFileRef, uri: string) => Promise<BackupFileOutcome>
): Promise<BackupFilesRestore> {
  const result: BackupFilesRestore = {
    restored: 0,
    present: 0,
    rejected: 0,
    missing: 0,
  }
  for (const file of files) {
    const uri = await source.fileUri(file.cid).catch(() => null)
    if (!uri) {
      result.missing += 1
      continue
    }
    try {
      result[await restore(file, uri)] += 1
    } catch {
      result.rejected += 1
    }
  }
  return result
}
