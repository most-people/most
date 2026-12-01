import type { MobileAccountBackup } from '../mobileCore/types'

// 远程模式下的本机备份快照（docs/data-custody-design.md §4.2，2026-12-02 决定）：
// 定期从远程节点拉取备份 v2 存在本机，节点消失后可用它恢复。
export const SNAPSHOT_INTERVAL_MS = 6 * 60 * 60 * 1000

export type BackupSnapshot = {
  savedAt: number
  nodeUrl: string
  backup: MobileAccountBackup
}

export function isSnapshotDue(savedAt: number | null | undefined, now: number) {
  return !savedAt || now - savedAt >= SNAPSHOT_INTERVAL_MS
}

/** Accepts only a v2 backup owned by `ownerAddress`; anything else is null. */
export function normalizeSnapshot(
  value: unknown,
  ownerAddress: string
): BackupSnapshot | null {
  if (!value || typeof value !== 'object') return null
  const snapshot = value as Partial<BackupSnapshot>
  const backup = snapshot.backup
  if (
    !Number.isSafeInteger(snapshot.savedAt) ||
    typeof snapshot.nodeUrl !== 'string' ||
    !backup ||
    backup.type !== 'mostbox.account-backup' ||
    backup.schemaVersion !== 2 ||
    String(backup.ownerAddress || '').toLowerCase() !==
      ownerAddress.toLowerCase()
  ) {
    return null
  }
  return snapshot as BackupSnapshot
}
