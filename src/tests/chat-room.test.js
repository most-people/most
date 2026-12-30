import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildChatSharePath,
  buildChatShareUrl,
  createRandomChannelId,
  getChannelIdFromHash,
  normalizeChatChannelId,
  parseChatChannelInput,
  shortenChannelName,
} from '../../server/src/core/chatRoom.js'
import { buildNodeInviteLink } from '../lib/nodeInviteLink.ts'

test('creates a 52-character random channel ID from 32 random bytes', () => {
  let requestedLength = 0
  const id = createRandomChannelId(bytes => {
    requestedLength = bytes.length
    bytes.fill(255)
  })

  assert.equal(requestedLength, 32)
  assert.equal(id.length, 52)
  assert.equal(id, `${'7'.repeat(51)}q`)
})

test('normalizes case when building and parsing chat share links', () => {
  assert.equal(normalizeChatChannelId(' Room_123 '), 'room_123')
  assert.equal(buildChatSharePath('Room_123'), '/chat/#room_123')
  assert.equal(
    buildChatShareUrl('ROOM_123', 'https://most.example/'),
    'https://most.example/chat/#room_123'
  )
  assert.equal(getChannelIdFromHash('#Room_123'), 'room_123')
  assert.equal(
    parseChatChannelInput(
      'https://most.example/chat/#ROOM_123',
      'https://most.example'
    ),
    'room_123'
  )
  assert.equal(parseChatChannelInput('Room_123'), 'room_123')
  assert.equal(
    parseChatChannelInput(
      buildNodeInviteLink({
        base: 'https://most.example',
        node: 'https://node.example',
        invite: 'code',
        to: buildChatSharePath('room_123'),
      })
    ),
    'room_123'
  )
  assert.equal(
    parseChatChannelInput('https://most.example/connect/#node=a&to=/files/'),
    ''
  )
  assert.equal(
    parseChatChannelInput('https://most.example/files/#room_123'),
    ''
  )
})

test('cuts long names and IDs on screen', () => {
  assert.equal(shortenChannelName('摄'.repeat(20)), '摄'.repeat(20))
  assert.equal(shortenChannelName('𠮷'.repeat(21)), `${'𠮷'.repeat(20)}…`)
})
