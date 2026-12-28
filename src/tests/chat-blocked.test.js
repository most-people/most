import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import {
  isBlockedAuthor,
  withoutBlockedMessages,
} from '../../server/src/core/chatBlocks.js'
import {
  getChatBlockedStorageKey,
  readStoredBlockedAuthors,
  storeBlockedAuthor,
} from '../lib/chatBlocked.js'
import {
  applyBlockedChannelMessageReadState,
  getUnreadVisibility,
  hasUnreadChannelMessage,
} from '../lib/chatUnread.js'

const MALLORY = `0x${'Ab'.repeat(20)}`
const ALICE = `0x${'11'.repeat(20)}`
const ME = `0x${'22'.repeat(20)}`

function createStorage() {
  const values = new Map()
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  }
}

describe('blocked people', () => {
  it('survive a reload, per account, and can be unblocked', () => {
    const storage = createStorage()
    const mine = getChatBlockedStorageKey(ME)
    storeBlockedAuthor(mine, MALLORY, 'Mallory', true, storage)

    const stored = readStoredBlockedAuthors(mine, storage)
    assert.equal(isBlockedAuthor(stored, MALLORY.toLowerCase()), true)
    assert.equal(isBlockedAuthor(stored, ALICE), false)
    assert.deepEqual(
      readStoredBlockedAuthors(getChatBlockedStorageKey(ALICE), storage),
      {}
    )

    storeBlockedAuthor(mine, MALLORY.toLowerCase(), '', false, storage)
    assert.deepEqual(readStoredBlockedAuthors(mine, storage), {})
  })

  it('reports a list that could not be saved', () => {
    const storage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('full')
      },
    }
    assert.throws(() => storeBlockedAuthor('key', MALLORY, '', true, storage))
  })

  it('have their messages hidden, not removed', () => {
    const messages = [
      { author: MALLORY, content: 'spam' },
      { author: ALICE, content: 'hi' },
    ]
    const blocked = { [MALLORY.toLowerCase()]: 'Mallory' }
    assert.deepEqual(withoutBlockedMessages(messages, blocked), [messages[1]])
    assert.equal(withoutBlockedMessages(messages, {}), messages)
  })
})

describe('unread state with blocked people', () => {
  const channel = time => ({
    name: 'team',
    lastMessageAt: new Date(time).toISOString(),
  })

  it('keeps a read chat read when a blocked person writes', () => {
    const { value } = applyBlockedChannelMessageReadState(
      { team: 1000 },
      { channelName: 'team', activityTime: 1000, messageTime: 2000 }
    )
    assert.equal(hasUnreadChannelMessage(channel(2000), value), false)
  })

  it('keeps other unread messages unread', () => {
    const previous = { team: 1000 }
    const result = applyBlockedChannelMessageReadState(previous, {
      channelName: 'team',
      activityTime: 1500,
      messageTime: 2000,
    })
    assert.equal(result.changed, false)
    assert.equal(hasUnreadChannelMessage(channel(2000), result.value), true)
  })

  it('tells hidden unread messages from ones the user sees', () => {
    const options = {
      lastReadAt: 1000,
      userAddress: ME,
      blocked: { [MALLORY.toLowerCase()]: '' },
    }
    const hiddenOnly = [
      { author: ALICE, timestamp: 900 },
      { author: ME, timestamp: 1100 },
      { author: MALLORY, timestamp: 1200 },
    ]
    assert.deepEqual(getUnreadVisibility(hiddenOnly, options), {
      visible: false,
      hidden: true,
    })
    assert.deepEqual(
      getUnreadVisibility(
        [...hiddenOnly, { author: ALICE, timestamp: 1300 }],
        options
      ),
      { visible: true, hidden: true }
    )
  })
})
