import { it } from 'node:test'
import assert from 'node:assert/strict'
import { decryptBackupText, encryptBackupText } from './backupCrypto'

const seed = '0x' + '11'.repeat(32)
const otherSeed = '0x' + '22'.repeat(32)
const text = JSON.stringify({ type: 'mostbox.account-backup', v: '中文' })
// Written by the web client's mostEncode (server/src/utils/mostWallet.js) for
// `text` and `seed`. The reverse direction is checked in
// server/tests/unit/mostWallet.test.js. A fixed vector keeps this test free of
// desktop dependencies, which the Android CI does not install.
const WEB_BACKUP =
  'mp://1.n8CpVnH2R+4JcRlGXLHGyrZMh7EqWaK3.1XSDSZwL0XNKGKBv/d6DscNM9pNjG0GRnAthxBOZ8Z/VAFCyIonn0nozAOELZ+h6bnqs5Kmwb1jEWHFEduk='

it('reads backups written by the web client', () => {
  assert.equal(decryptBackupText(WEB_BACKUP, seed), text)
  assert.equal(decryptBackupText(encryptBackupText(text, seed), seed), text)
})

it('returns null for a wrong seed or a non-backup file', () => {
  const encrypted = encryptBackupText('secret', seed)
  assert.equal(decryptBackupText(encrypted, otherSeed), null)
  assert.equal(decryptBackupText('hello', seed), null)
  assert.equal(decryptBackupText('mp://1.@@.@@', seed), null)
})
