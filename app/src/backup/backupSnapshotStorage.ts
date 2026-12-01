import * as FileSystem from 'expo-file-system/legacy'
import { normalizeSnapshot, type BackupSnapshot } from './backupSnapshot'

// 保存在 App 私有目录，未加密：生成快照时没有密码，加密需要聊天种子。
// 读取时只接受当前身份的快照。
const SNAPSHOT_FILE = 'mostbox-backup-snapshot.json'

function snapshotUri() {
  const base = FileSystem.documentDirectory || FileSystem.cacheDirectory
  return base ? `${base.replace(/\/$/, '')}/${SNAPSHOT_FILE}` : ''
}

export async function loadBackupSnapshot(ownerAddress: string) {
  const uri = snapshotUri()
  if (!uri) return null
  try {
    const info = await FileSystem.getInfoAsync(uri)
    if (!info.exists) return null
    return normalizeSnapshot(
      JSON.parse(await FileSystem.readAsStringAsync(uri)),
      ownerAddress
    )
  } catch {
    return null
  }
}

export async function saveBackupSnapshot(snapshot: BackupSnapshot) {
  const uri = snapshotUri()
  if (!uri) return
  await FileSystem.writeAsStringAsync(uri, JSON.stringify(snapshot))
}
