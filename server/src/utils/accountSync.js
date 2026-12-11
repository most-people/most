import nacl from 'tweetnacl'
import {
  ACCOUNT_SYNC_ENVELOPE_PREFIX,
  accountSyncTopics,
  bytesToHex,
  compareAccountEntries,
  openAccountEntry as openWith,
  sealAccountEntry as sealWith,
} from '../core/accountSyncLog.js'

export { ACCOUNT_SYNC_ENVELOPE_PREFIX, compareAccountEntries }

/** signatures.md §7.4 sync topic (file swarm), as hex. */
export function deriveAccountSyncTopic(syncKey) {
  return bytesToHex(accountSyncTopics(syncKey).topic)
}

export function sealAccountEntry(entry, syncKey) {
  return sealWith(entry, syncKey, nacl.secretbox)
}

export function openAccountEntry(envelope, syncKey) {
  return openWith(envelope, syncKey, nacl.secretbox)
}
