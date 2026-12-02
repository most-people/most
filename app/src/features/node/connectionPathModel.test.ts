import { test } from 'node:test'
import assert from 'node:assert/strict'
import { connectionPathEntries } from './connectionPathModel'
import { messages } from '../../i18n/messages'

test('lists non-zero connection paths in a fixed order', () => {
  assert.deepEqual(connectionPathEntries(undefined), [])
  assert.deepEqual(
    connectionPathEntries({ relay: 1, lan: 2, open: 0, unknown: 1 }),
    [
      { key: 'node.path.lan', count: 2 },
      { key: 'node.path.relay', count: 1 },
      { key: 'node.path.unknown', count: 1 },
    ]
  )
  for (const locale of Object.keys(messages) as (keyof typeof messages)[]) {
    assert.ok(messages[locale]['node.path.holepunch'])
  }
})
