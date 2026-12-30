import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import tr46 from 'tr46'
import { createChannelNames } from '../../server/src/core/channelName.js'
import { resolveChannelHandle } from '../../server/src/core/channelKeysV2.js'
import {
  buildChatShareUrl,
  parseChatChannelInput,
} from '../../server/src/core/chatRoom.js'

const vectors = JSON.parse(
  fs.readFileSync(
    new URL(
      '../../docs/protocol/vectors/v2/channel-name.json',
      import.meta.url
    ),
    'utf8'
  )
)
const { toChannelId, isJoinableId, toChannelName } = createChannelNames(tr46)

test('turns names in any script into IDs nodes accept, and back', () => {
  for (const { input, id, name, key } of vectors.names) {
    assert.equal(toChannelId(input), id, input)
    assert.equal(toChannelId(id), id, input)
    assert.equal(isJoinableId(id), true, input)
    assert.equal(toChannelName(id), name, input)
    assert.equal(toChannelId(name), id, input)
    const resolved = resolveChannelHandle(id)
    assert.equal(resolved.kind, 'public', input)
    assert.equal(resolved.key.toString('hex'), key, input)
  }
})

test('refuses names a domain cannot have and shows them as they are', () => {
  for (const input of [...vectors.invalidNames, '摄'.repeat(5000)]) {
    const id = toChannelId(input)
    assert.equal(isJoinableId(id), false, input)
    assert.equal(toChannelName(id), id, input)
  }
})

test('keeps private credentials and rejects mistyped ones', () => {
  const credential = `${'7'.repeat(51)}q`
  assert.equal(toChannelId(` ${credential.toUpperCase()} `), credential)
  assert.equal(isJoinableId(credential), true)
  assert.equal(toChannelName(credential), credential)
  assert.equal(resolveChannelHandle(`${'a'.repeat(51)}b`), null)
})

test('parses names in links, before and after encoding', () => {
  const parse = value => parseChatChannelInput(value, undefined, toChannelId)
  const id = 'xn--5us71l3reqqr0jq'
  const link = buildChatShareUrl(id, 'https://most.example')
  assert.equal(link, `https://most.example/chat/#${id}`)
  for (const value of [
    '摄影爱好者',
    '#摄影爱好者',
    link,
    'https://most.example/chat/#摄影爱好者',
    `https://most.example/chat/#${encodeURIComponent('摄影爱好者')}`,
  ]) {
    assert.equal(parse(value), id, value)
  }
  assert.equal(parse('https://most.example/files/#摄影'), '')
})
