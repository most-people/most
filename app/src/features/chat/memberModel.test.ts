import assert from 'node:assert/strict'
import test from 'node:test'
import { getChannelMembers, withDistinctLabels } from './memberModel'

const ANN = `0x${'a'.repeat(40)}`
const BOB = `0x${'b'.repeat(40)}`
const CAT = `0x${'c'.repeat(40)}`
const present = (address: string, online: boolean) => ({
  channelKey: 'room',
  channelId: 'room',
  address,
  lastSeen: 1,
  online,
})

test('lists authors, profiles and present members once, online first', () => {
  const members = getChannelMembers(
    [{ address: ANN, displayName: 'Ann' }],
    [
      { author: ANN, authorName: 'old name', content: 'hi' },
      { author: BOB, authorName: 'Bob#BBBB', content: 'hi' },
      { author: 'system', authorName: 'system', content: 'x', type: 'system' },
    ],
    [present(BOB.toUpperCase().replace('0X', '0x'), true), present(CAT, false)]
  )
  assert.deepEqual(
    members.map(({ address, label, online }) => [address, label, online]),
    [
      [BOB, 'Bob', true],
      [ANN, 'Ann', false],
    ]
  )
})

test('a member without a name is shown by address', () => {
  assert.equal(
    getChannelMembers([], [], [present(CAT, true)])[0].label,
    '0xcccc...cccc'
  )
})

test('members with one name are told apart', () => {
  assert.deepEqual(
    withDistinctLabels([
      { address: ANN, label: 'Sam' },
      { address: BOB, label: 'sam' },
      { address: CAT, label: 'Cat' },
    ]).map(member => member.label),
    ['Sam#AAAA', 'sam#BBBB', 'Cat']
  )
})
