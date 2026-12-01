import { it } from 'node:test'
import assert from 'node:assert/strict'
import {
  SNAPSHOT_INTERVAL_MS,
  isSnapshotDue,
  normalizeSnapshot,
} from './backupSnapshot'

const owner = '0x' + 'a'.repeat(40)
const backup = {
  type: 'mostbox.account-backup',
  schemaVersion: 2,
  ownerAddress: owner,
}

it('saves a snapshot when none exists or the last one is old enough', () => {
  const now = 10 * SNAPSHOT_INTERVAL_MS
  assert.equal(isSnapshotDue(null, now), true)
  assert.equal(isSnapshotDue(now - SNAPSHOT_INTERVAL_MS, now), true)
  assert.equal(isSnapshotDue(now - SNAPSHOT_INTERVAL_MS + 1, now), false)
})

it('keeps only v2 snapshots owned by the signed-in identity', () => {
  const snapshot = { savedAt: 1, nodeUrl: 'https://node.example', backup }
  assert.deepEqual(normalizeSnapshot(snapshot, owner.toUpperCase()), snapshot)
  assert.equal(normalizeSnapshot(snapshot, '0x' + 'b'.repeat(40)), null)
  assert.equal(
    normalizeSnapshot(
      { ...snapshot, backup: { ...backup, schemaVersion: 1 } },
      owner
    ),
    null
  )
  assert.equal(normalizeSnapshot({ ...snapshot, savedAt: 'x' }, owner), null)
  assert.equal(normalizeSnapshot(null, owner), null)
})
