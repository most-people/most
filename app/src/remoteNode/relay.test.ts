import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeRelayPublicKey } from './relay'

test('relay public key accepts 64 hex characters and lowercases them', () => {
  const key = 'AB'.repeat(32)
  assert.equal(normalizeRelayPublicKey(` ${key} `), key.toLowerCase())
})

test('relay public key rejects anything else as no relay', () => {
  assert.equal(normalizeRelayPublicKey(''), '')
  assert.equal(normalizeRelayPublicKey('ab'.repeat(31)), '')
  assert.equal(normalizeRelayPublicKey('ab'.repeat(33)), '')
  assert.equal(normalizeRelayPublicKey('zz'.repeat(32)), '')
  assert.equal(normalizeRelayPublicKey(null), '')
  assert.equal(normalizeRelayPublicKey(42), '')
})
