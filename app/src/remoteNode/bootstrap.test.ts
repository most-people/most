import { it } from 'node:test'
import assert from 'node:assert/strict'
import { normalizeNodeConfig } from '../../../server/src/node/config.js'
import { normalizeBootstrap, parseBootstrapInput } from './bootstrap'

const samples = [
  ' 10.0.0.2@boot.example.org:49737 ',
  'boot.example.org:49737',
  'boot.example.org:49737',
  '127.0.0.1:0',
  'no-port',
  'a b:1',
  'host:70000',
  42,
]

it('accepts the same bootstrap entries as the desktop node config', () => {
  assert.deepEqual(
    normalizeBootstrap(samples),
    normalizeNodeConfig({ node: { bootstrap: samples } }).bootstrap
  )
  assert.deepEqual(normalizeBootstrap('host:1'), [])
})

it('parses one entry per line or comma and reports rejected entries', () => {
  assert.deepEqual(parseBootstrapInput('a.example:1\n\nb.example:2, bad'), {
    valid: ['a.example:1', 'b.example:2'],
    invalid: ['bad'],
  })
  assert.deepEqual(parseBootstrapInput(''), { valid: [], invalid: [] })
})
