import assert from 'node:assert/strict'
import test from 'node:test'
import {
  shouldShowMessageTime,
  channelDisplayName,
  channelLabel,
  channelShareText,
  addJoinedChannel,
  copyConversations,
  dropConversations,
  getJoinedChannels,
  normalizeHiddenConversations,
  normalizeConversationState,
  getConversationDraft,
  getConversationSummaries,
  getRemainingHiddenConversations,
  markConversationRead,
  setConversationDraft,
  clearSentDraft,
  blockAuthor,
  unblockAuthor,
  withoutBlockedMessages,
  withoutBlockedChannelMessages,
} from './conversationModel'
import type { ChatMessage } from '../../chat/chatProtocol'

test('contacts use only joined channel identities and show no fixtures when empty', () => {
  assert.deepEqual(getJoinedChannels([]), [])
  assert.deepEqual(
    getJoinedChannels([
      { channelKey: '8848', name: 'Display name' },
      { name: '8848' },
      { channelId: 'other' },
      {},
    ]).map(channel => channel.name),
    ['8848', 'other']
  )
})

test('invalid persisted conversation entries do not introduce fake channels', () => {
  assert.deepEqual(normalizeHiddenConversations({ channels: ['8848'] }), [])
  assert.deepEqual(
    normalizeHiddenConversations(['8848', null, 4, '8848', '']),
    ['8848']
  )
})

test('channel remarks preserve identity and pinned channels sort before ordinary channels', () => {
  const channels = getJoinedChannels([
    { channelKey: '8848', remark: 'Team', pinned: false, public: true },
    { channelKey: 'other', remark: 'Pinned team', pinned: true },
  ])
  assert.deepEqual(channels, [
    {
      name: 'other',
      handle: '',
      remark: 'Pinned team',
      pinned: true,
      public: false,
    },
    { name: '8848', handle: '', remark: 'Team', pinned: false, public: true },
  ])
  assert.deepEqual(getJoinedChannels([{ ...channels[1], remark: '' }]), [
    { name: '8848', handle: '', remark: '', pinned: false, public: true },
  ])
})

test('channels show and share the handle people type, never a private credential', () => {
  const publicId = 'a'.repeat(64)
  const credential = 'b'.repeat(52)
  const [pub, priv] = getJoinedChannels([
    { channelKey: publicId, channelId: 'general', public: true },
    { channelKey: 'c'.repeat(64), channelId: credential },
  ])
  assert.equal(pub.name, publicId)
  assert.equal(channelLabel(pub), 'general')
  assert.equal(channelDisplayName(pub), '#general')
  assert.equal(channelShareText(pub), '#general')
  assert.equal(channelDisplayName({ ...pub, remark: 'Team' }), 'Team')
  // The credential joins the channel, so it is shared but never shown.
  assert.equal(channelLabel(priv), 'c'.repeat(64))
  assert.equal(channelShareText(priv), `#${credential}`)
  // Without a handle the public ID is all there is.
  assert.equal(channelShareText({ name: publicId, handle: '' }), `#${publicId}`)
  // A name in another script is shown decoded and shared as its ID.
  const encoded = { name: publicId, handle: 'xn--p3t50i', remark: '' }
  assert.equal(channelDisplayName(encoded), '#摄影')
  assert.equal(channelShareText(encoded), '#xn--p3t50i')
  // A long public name is not mistaken for a credential.
  assert.equal(
    channelLabel({ ...encoded, handle: 'z'.repeat(63) }),
    'z'.repeat(63)
  )
  // Re-normalizing an already joined channel keeps its handle for display.
  const [again] = getJoinedChannels([pub])
  assert.equal(again.handle, 'general')
  assert.equal(channelDisplayName(again), '#general')
})

test('a joined channel shows its handle, also over an earlier entry without one', () => {
  const id = 'a'.repeat(64)
  const [other] = getJoinedChannels([
    { channelKey: 'b'.repeat(64), channelId: 'pinned', pinned: true },
  ])
  const [placeholder] = getJoinedChannels([{ channelKey: id }])
  const joined = { channelKey: id, channelId: 'general', public: true }
  for (const before of [[other], [other, placeholder]]) {
    const after = addJoinedChannel(before, joined)
    assert.deepEqual(after.map(channelDisplayName), ['#pinned', '#general'])
  }
})

const aliceMessage = (timestamp: number, content = 'Hello'): ChatMessage => ({
  author: 'alice',
  authorName: 'Alice',
  content,
  timestamp,
})

test('drafts stay in their own channel and removing a sent draft keeps other drafts', () => {
  let state = normalizeConversationState(null)
  state = setConversationDraft(state, '# Team ', 'Unsent in team')
  state = setConversationDraft(state, 'other', 'Unsent in other')
  assert.equal(getConversationDraft(state, 'team'), 'Unsent in team')
  assert.equal(getConversationDraft(state, 'other'), 'Unsent in other')
  assert.equal(getConversationDraft(state, 'constructor'), '')
  state = setConversationDraft(state, '__proto__', 'Safe draft')
  assert.equal(getConversationDraft(state, '__proto__'), 'Safe draft')
  state = setConversationDraft(state, 'team', '')
  assert.equal(getConversationDraft(state, 'team'), '')
  assert.equal(getConversationDraft(state, 'other'), 'Unsent in other')
  assert.equal(setConversationDraft(state, 'other', 'Unsent in other'), state)
})

test('a sent draft is removed without losing what was typed while sending', () => {
  const draft = (value: string) =>
    setConversationDraft(normalizeConversationState(null), 'team', value)
  const after = (value: string, sent: string) =>
    getConversationDraft(clearSentDraft(draft(value), 'team', sent), 'team')
  assert.equal(after('4-04', '4-04'), '')
  assert.equal(after('  4-04 \n', '4-04'), '')
  assert.equal(after('4-044-05', '4-04'), '4-05')
  assert.equal(after('Hello there', 'Hello'), 'there')
  // Rewritten while sending: it is a new message, keep all of it.
  assert.equal(after('Something else', 'Hello'), 'Something else')
  assert.equal(after('', 'Hello'), '')
})

test('persisted conversation state accepts only canonical draft and read records', () => {
  assert.deepEqual(
    normalizeConversationState({
      drafts: { '# TEAM ': 'Draft', blank: '', number: 7 },
      readAt: { '# TEAM ': 100, bad: -1, infinite: Infinity, text: '200' },
    }),
    { drafts: { team: 'Draft' }, readAt: { team: 100 }, blocked: {} }
  )
  assert.deepEqual(normalizeConversationState({ drafts: [], readAt: [] }), {
    drafts: {},
    readAt: {},
    blocked: {},
  })
})

test('unread messages exclude the current author and duplicate history events', () => {
  const joined = getJoinedChannels([{ name: 'team' }])
  const baseline = [aliceMessage(100)]
  const state = markConversationRead(
    normalizeConversationState(null),
    'team',
    baseline
  )
  const incoming = aliceMessage(200)
  const own = { ...aliceMessage(300), author: 'bob' }
  const messages = { team: [...baseline, incoming, incoming, own] }
  const summary = getConversationSummaries(joined, messages, state, 'bob')[0]
  assert.equal(summary.unread, 1)
  assert.equal(summary.lastMessage, own)
  const read = markConversationRead(state, 'team', messages.team)
  assert.equal(
    getConversationSummaries(joined, messages, read, 'bob')[0].unread,
    0
  )
  assert.equal(markConversationRead(read, 'team', baseline), read)
})

test('removed conversations return for new incoming messages, while historical, own and system messages stay hidden', () => {
  const original = aliceMessage(100)
  const state = markConversationRead(normalizeConversationState(null), 'team', [
    original,
  ])
  const own = { ...aliceMessage(200), author: 'bob' }
  const system = { ...aliceMessage(300), type: 'system' }
  assert.deepEqual(
    getRemainingHiddenConversations(
      ['team'],
      { team: [original, own, system] },
      state,
      'bob'
    ),
    ['team']
  )
  assert.deepEqual(
    getRemainingHiddenConversations(
      ['team'],
      { team: [original, aliceMessage(400)] },
      state,
      'bob'
    ),
    []
  )
  assert.deepEqual(
    getRemainingHiddenConversations(['team'], {}, state, 'bob'),
    ['team']
  )
  assert.deepEqual(
    getRemainingHiddenConversations(
      ['team'],
      { team: [original] },
      normalizeConversationState(null),
      'bob'
    ),
    ['team']
  )
})

test('deleting an unread conversation establishes a baseline that survives reload without replaying it', () => {
  const baseline = [aliceMessage(100), aliceMessage(200)]
  const state = markConversationRead(
    normalizeConversationState(null),
    'team',
    baseline
  )
  const reloaded = normalizeConversationState(JSON.parse(JSON.stringify(state)))
  assert.deepEqual(
    getRemainingHiddenConversations(
      ['team'],
      { team: baseline },
      reloaded,
      'bob'
    ),
    ['team']
  )
  const address = '0x2Fd13F1a54488cFF329b7a4997351CA0847C08Cc'
  const own = { ...aliceMessage(300), author: address.toLowerCase() }
  assert.deepEqual(
    getRemainingHiddenConversations(
      ['team'],
      { team: [...baseline, own] },
      reloaded,
      address
    ),
    ['team']
  )
  assert.deepEqual(
    getRemainingHiddenConversations(
      ['team'],
      { team: [...baseline, aliceMessage(400)] },
      reloaded,
      address
    ),
    []
  )
})

test('system profile events neither replace conversation previews nor count as unread', () => {
  const joined = getJoinedChannels([{ name: 'team' }])
  const baseline = aliceMessage(100)
  const ownAddress = '0x2Fd13F1a54488cFF329b7a4997351CA0847C08Cc'
  const own = { ...aliceMessage(200), author: ownAddress.toLowerCase() }
  const system = {
    ...aliceMessage(300),
    type: 'system',
    content: 'channel.member.joined',
  }
  const state = markConversationRead(normalizeConversationState(null), 'team', [
    baseline,
  ])
  const summary = getConversationSummaries(
    joined,
    { team: [baseline, own, system] },
    state,
    ownAddress
  )[0]
  assert.equal(summary.unread, 0)
  assert.equal(summary.lastMessage, own)
  assert.equal(markConversationRead(state, 'team', [system]), state)
})

test('the conversation list sorts pinned first then recent activity and searches remarks and file names', () => {
  const channels = getJoinedChannels([
    { name: 'old', pinned: true },
    { name: 'older', remark: 'Design team' },
    { name: 'new' },
  ])
  const messages = {
    old: [aliceMessage(100)],
    older: [aliceMessage(200)],
    new: [
      {
        ...aliceMessage(300),
        attachment: {
          kind: 'file' as const,
          cid: 'cid',
          fileName: 'meeting-notes.pdf',
          link: 'most://cid',
        },
      },
    ],
  }
  const state = normalizeConversationState(null)
  assert.deepEqual(
    getConversationSummaries(channels, messages, state, 'bob').map(
      item => item.name
    ),
    ['old', 'new', 'older']
  )
  assert.deepEqual(
    getConversationSummaries(
      channels,
      messages,
      state,
      'bob',
      [],
      ' DESIGN '
    ).map(item => item.name),
    ['older']
  )
  assert.deepEqual(
    getConversationSummaries(channels, messages, state, 'bob', [], 'notes').map(
      item => item.name
    ),
    ['new']
  )
  assert.equal(
    getConversationSummaries(channels, messages, state, 'bob', ['new'], 'notes')
      .length,
    0
  )
  assert.deepEqual(
    getConversationSummaries(
      channels,
      messages,
      state,
      'bob',
      [],
      ' #NEW '
    ).map(item => item.name),
    ['new']
  )
})

test('time separators group nearby messages but retain gaps, day boundaries and missing timestamps', () => {
  const at = (timestamp?: number | string): ChatMessage => ({
    author: 'a',
    authorName: 'A',
    content: '',
    timestamp,
  })
  const start = new Date(2026, 9, 16, 12).getTime()
  assert.equal(shouldShowMessageTime(at(start)), true)
  assert.equal(shouldShowMessageTime(at(start + 299999), at(start)), false)
  assert.equal(shouldShowMessageTime(at(start + 300000), at(start)), true)
  assert.equal(shouldShowMessageTime(at('invalid'), at(start)), false)
  assert.equal(shouldShowMessageTime(at(start), at()), true)
  assert.equal(
    shouldShowMessageTime(
      at(new Date(2026, 9, 17, 0, 1).getTime()),
      at(new Date(2026, 9, 16, 23, 59).getTime())
    ),
    true
  )
})

test('blocked authors are hidden locally and can be unblocked', () => {
  const address = '0xAbCdEf0123456789aBcDeF0123456789AbCdEf01'
  const state = blockAuthor(
    normalizeConversationState(null),
    address,
    'Mallory'
  )
  assert.deepEqual(state.blocked, { [address.toLowerCase()]: 'Mallory' })
  assert.equal(blockAuthor(state, address.toLowerCase(), 'Other'), state)
  assert.deepEqual(
    normalizeConversationState(JSON.parse(JSON.stringify(state))).blocked,
    state.blocked
  )

  const messages: ChatMessage[] = [
    {
      content: 'hi',
      author: address.toUpperCase().replace('0X', '0x'),
      authorName: 'Mallory',
    },
    { content: 'hello', author: 'alice', authorName: 'Alice' },
    { content: 'joined', author: address, authorName: '', type: 'system' },
  ]
  assert.deepEqual(
    withoutBlockedMessages(messages, state.blocked).map(item => item.content),
    ['hello', 'joined']
  )
  const channels = { team: messages }
  assert.equal(withoutBlockedChannelMessages(channels, {}), channels)
  assert.deepEqual(
    withoutBlockedChannelMessages(channels, state.blocked).team.map(
      item => item.content
    ),
    ['hello', 'joined']
  )

  const unblocked = unblockAuthor(state, address)
  assert.deepEqual(unblocked.blocked, {})
  assert.equal(unblockAuthor(unblocked, address), unblocked)
})

test('signing in carries a guest’s blocks and read marks to the account', () => {
  const guest = `0x${'9e'.repeat(20)}`
  const account = `0x${'a1'.repeat(20)}`
  const records = {
    [`state:/data:${guest}`]: {
      drafts: { team: 'guest draft', other: 'only guest' },
      readAt: { team: 5 },
      blocked: { '0xbad': 'Bad' },
    },
    [`/data:${guest}`]: ['hidden'],
    [`state:/data:${account}`]: {
      drafts: { team: 'account draft' },
      readAt: {},
      blocked: {},
    },
    [`state:/data:0xother`]: { drafts: { team: 'someone else' } },
  }
  const copied = copyConversations(records, guest, account)
  assert.deepEqual(copied[`state:/data:${account}`], {
    drafts: { team: 'account draft', other: 'only guest' },
    readAt: { team: 5 },
    blocked: { '0xbad': 'Bad' },
  })
  assert.deepEqual(copied[`/data:${account}`], ['hidden'])
  assert.deepEqual(
    Object.keys(dropConversations(copied, guest)).sort(),
    [`/data:${account}`, `state:/data:${account}`, 'state:/data:0xother'].sort()
  )
})
