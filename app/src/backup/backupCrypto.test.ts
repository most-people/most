import { it } from 'node:test'
import assert from 'node:assert/strict'
import { mostDecode, mostEncode } from '../../../server/src/utils/mostWallet.js'
import { decryptBackupText, encryptBackupText } from './backupCrypto'

const seed = '0x' + '11'.repeat(32)
const otherSeed = '0x' + '22'.repeat(32)

it('reads backups written by the web client and vice versa', () => {
  const text = JSON.stringify({ type: 'mostbox.account-backup', v: '中文' })
  assert.equal(decryptBackupText(mostEncode(text, seed), seed), text)
  assert.equal(mostDecode(encryptBackupText(text, seed), seed), text)
})

it('returns null for a wrong seed or a non-backup file', () => {
  const encrypted = encryptBackupText('secret', seed)
  assert.equal(decryptBackupText(encrypted, otherSeed), null)
  assert.equal(decryptBackupText('hello', seed), null)
  assert.equal(decryptBackupText('mp://1.@@.@@', seed), null)
})
