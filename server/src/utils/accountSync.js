import { concat, sha256 } from 'ethers'
import nacl from 'tweetnacl'
import {
  ACCOUNT_SYNC_ENVELOPE_PREFIX,
  hexToBytes,
  normalizeSyncKey,
  compareAccountEntries,
  openAccountEntry as openWith,
  sealAccountEntry as sealWith,
} from '../core/accountSyncLog.js'
import { label } from '../core/protocolV2.js'

export { ACCOUNT_SYNC_ENVELOPE_PREFIX, compareAccountEntries }

/**
 * signatures.md §7.4 sync topic (file swarm), as hex: the same value as
 * accountSyncTopics(syncKey).topic. Computed with ethers because the web
 * bundle stubs out node:crypto, which protocolV2's H() needs.
 */
export function deriveAccountSyncTopic(syncKey) {
  const key = hexToBytes(normalizeSyncKey(syncKey))
  return sha256(concat([label('topic/account-sync'), key])).slice(2)
}

export function sealAccountEntry(entry, syncKey) {
  return sealWith(entry, syncKey, nacl.secretbox)
}

export function openAccountEntry(envelope, syncKey) {
  return openWith(envelope, syncKey, nacl.secretbox)
}
