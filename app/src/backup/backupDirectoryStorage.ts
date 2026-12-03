import { Directory, File, Paths } from 'expo-file-system'
import type {
  BackupDirectorySource,
  BackupDirectoryTarget,
} from './backupFiles'

const ACCOUNT_FILE = 'account.txt'
const FILES_DIR = 'files'

function isPickerCancelled(error: unknown) {
  return /cancel/i.test(error instanceof Error ? error.message : String(error))
}

/** System folder picker; null when the user cancels. */
async function pickDirectory() {
  try {
    return await Directory.pickDirectoryAsync()
  } catch (error) {
    if (isPickerCancelled(error)) return null
    throw error
  }
}

function child<T extends File | Directory>(
  parent: Directory,
  name: string,
  kind: new (...uris: string[]) => T
): T | null {
  const found = parent
    .list()
    .find(item => item instanceof kind && item.name === name)
  return (found as T | undefined) ?? null
}

/** Creates `<folderName>/` with `files/` inside a folder the user picks. */
export async function pickBackupDirectoryTarget(
  folderName: string
): Promise<BackupDirectoryTarget | null> {
  const parent = await pickDirectory()
  if (!parent) return null
  const root = parent.createDirectory(folderName)
  const filesDir = root.createDirectory(FILES_DIR)
  return {
    async writeFile(cid, localUri) {
      const target = filesDir.createFile(cid, 'application/octet-stream')
      await new File(localUri).copy(target, { overwrite: true })
    },
    async writeAccount(text) {
      root.createFile(ACCOUNT_FILE, 'text/plain').write(text)
    },
  }
}

/**
 * Reads a backup folder the user picks. Files are copied into the app cache
 * first, because the built-in node can only read local paths.
 */
export async function pickBackupDirectorySource(): Promise<{
  source: BackupDirectorySource
  cleanup: () => void
} | null> {
  const root = await pickDirectory()
  if (!root) return null
  const cache = new Directory(Paths.cache, `mostbox-restore-${Date.now()}`)
  cache.create({ intermediates: true, idempotent: true })
  let filesDir: Directory | null | undefined
  return {
    source: {
      async readAccount() {
        const account = child(root, ACCOUNT_FILE, File)
        if (!account) throw new Error(`${ACCOUNT_FILE} is missing`)
        return account.text()
      },
      async fileUri(cid) {
        if (filesDir === undefined) filesDir = child(root, FILES_DIR, Directory)
        const file = filesDir ? child(filesDir, cid, File) : null
        if (!file) return null
        const local = new File(cache, cid)
        await file.copy(local, { overwrite: true })
        return local.uri
      },
    },
    cleanup() {
      try {
        cache.delete()
      } catch {
        // Cache cleanup is best effort; the OS also clears the cache.
      }
    },
  }
}
