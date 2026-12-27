import assert from 'node:assert/strict'
import test from 'node:test'
import type { ChatMessage } from '../../chat/chatProtocol'
import {
  getConversationSummaries,
  normalizeConversationState,
} from './conversationModel'
import {
  getDraftMentions,
  getMentionSuggestions,
  getMentionTargets,
  getMessageParts,
  insertMention,
} from './mentionModel'

const OWN = `0x${'1'.repeat(40)}`
const ANN = `0x${'a'.repeat(40)}`
const BOB = `0x${'b'.repeat(40)}`
const message = (author: string, authorName: string): ChatMessage => ({
  author,
  authorName,
  content: 'hi',
  timestamp: 10,
})

test('offers members and message authors, not yourself or blocked users', () => {
  const targets = getMentionTargets(
    [{ address: ANN, displayName: 'Ann Lee' }, { address: OWN }],
    [message(ANN, 'old name'), message(BOB, 'Bob#BBBB')],
    OWN,
    {}
  )
  assert.deepEqual(
    targets.map(({ address, label }) => [address, label]),
    [
      [ANN, 'Ann Lee'],
      [BOB, 'Bob'],
    ]
  )
  assert.deepEqual(
    getMentionTargets([{ address: ANN }], [], OWN, { [ANN]: 'Ann' }),
    []
  )
})

test('tells members with the same name apart by address', () => {
  const targets = getMentionTargets(
    [
      { address: ANN, displayName: 'Sam' },
      { address: BOB, displayName: 'sam' },
    ],
    [],
    OWN,
    {}
  )
  assert.deepEqual(
    targets.map(target => target.label),
    ['Sam#AAAA', 'sam#BBBB']
  )
  assert.equal(getDraftMentions('@sam#BBBB hi', targets)[0].address, BOB)
})

test('picking a suggestion mentions that member when sent', () => {
  const targets = [
    { address: ANN, label: 'Ann Lee' },
    { address: BOB, label: 'Bob' },
  ]
  assert.equal(getMentionSuggestions('hi @', 4, targets).length, 2)
  assert.deepEqual(getMentionSuggestions('hi @an', 6, targets), [targets[0]])
  assert.deepEqual(getMentionSuggestions('hi an', 5, targets), [])
  const picked = insertMention('hi @an!', 6, targets[0])
  assert.deepEqual(picked, { content: 'hi @Ann Lee !', caret: 12 })
  assert.deepEqual(getDraftMentions(` ${picked.content}`, targets), [
    { address: ANN, label: 'Ann Lee', start: 3, end: 11 },
  ])
  assert.deepEqual(getDraftMentions('mail@Bob', targets), [])
})

test('splits a message at its mentions and ignores ranges that do not fit', () => {
  const mention = { address: BOB, label: 'Bob', start: 3, end: 7 }
  assert.deepEqual(
    getMessageParts({ content: 'hi @Bob ok', mentions: [mention] }),
    [{ text: 'hi ' }, { text: '@Bob', address: BOB }, { text: ' ok' }]
  )
  assert.deepEqual(
    getMessageParts({ content: 'hi there', mentions: [mention] }),
    [{ text: 'hi there' }]
  )
})

test('marks a chat with an unread mention of the user', () => {
  const channel = {
    name: 'room',
    handle: 'room',
    public: true,
    remark: '',
    pinned: false,
  }
  const mentioned: ChatMessage = {
    ...message(ANN, 'Ann'),
    content: '@Me',
    mentions: [{ address: OWN, label: 'Me', start: 0, end: 3 }],
  }
  const summary = (readAt: number) =>
    getConversationSummaries(
      [channel],
      { room: [mentioned] },
      normalizeConversationState({ readAt: { room: readAt } }),
      OWN
    )[0].mentioned
  assert.equal(summary(5), true)
  assert.equal(summary(10), false)
})
