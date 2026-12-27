import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildSignedEntry,
  readSignedMessageEntry,
  signedMessageError,
} from './channel-signed-entry.mjs'
import { signMessage } from './signed-message.test-helper.mjs'

const channelId = 'a'.repeat(64)
const mention = {
  address: `0x${'b'.repeat(40)}`,
  label: 'Bob',
  start: 3,
  end: 7,
}

test('a message keeps its mentions', async () => {
  const signed = await signMessage(channelId, 'hi @Bob', {
    mentions: [mention],
  })
  assert.equal(signedMessageError(signed, { channelId }), '')
  const message = readSignedMessageEntry(buildSignedEntry(signed, 1), channelId)
  assert.deepEqual(message.mentions, [mention])
})

test('mentions that do not fit the text are refused, and hidden when read', async () => {
  for (const mentions of [
    [{ ...mention, label: 'Ann' }],
    [{ ...mention, extra: 1 }],
    [mention, mention],
    'Bob',
  ]) {
    const signed = await signMessage(channelId, 'hi @Bob', { mentions })
    assert.equal(signedMessageError(signed, { channelId }), 'invalid mentions')
    const message = readSignedMessageEntry(
      buildSignedEntry(signed, 1),
      channelId
    )
    assert.equal(message.content, 'hi @Bob')
    assert.equal(Object.hasOwn(message, 'mentions'), false)
  }
})
