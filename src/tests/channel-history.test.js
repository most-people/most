import assert from 'node:assert/strict'
import test from 'node:test'
import { readChannelHistoryRange } from '../lib/channelMessages.js'

// Pages of two messages over timestamps 1..n; the cursor is the oldest one read.
function pager(timestamps) {
  const reads = []
  return {
    reads,
    fetchPage: async before => {
      reads.push(before)
      const older = timestamps.filter(time => !before || time < Number(before))
      const page = older.slice(-2)
      return {
        messages: page.map(timestamp => ({ timestamp })),
        nextCursor: older.length > page.length ? String(page[0]) : null,
      }
    },
  }
}
const times = range => range.messages.map(message => message.timestamp)

test('reads only the newest page before the reader pages back', async () => {
  const { fetchPage, reads } = pager([1, 2, 3, 4, 5])
  const range = await readChannelHistoryRange(fetchPage)
  assert.deepEqual(times(range), [4, 5])
  assert.equal(range.nextCursor, '4')
  assert.equal(reads.length, 1)
})

test('re-reads down to where the reader had paged back', async () => {
  // 2.5 arrived late, inside the loaded range.
  const { fetchPage } = pager([1, 2, 2.5, 3, 4, 5])
  const range = await readChannelHistoryRange(fetchPage, 2.5)
  assert.deepEqual(times(range), [2.5, 3, 4, 5])
  assert.equal(range.nextCursor, '2.5')
})

test('does not grow the range on every refresh', async () => {
  const { fetchPage, reads } = pager([1, 2, 3, 4, 5, 6])
  await readChannelHistoryRange(fetchPage, 3)
  assert.equal(reads.length, 2)
})

test('stops at the start of the history', async () => {
  const { fetchPage } = pager([3, 4, 5])
  const range = await readChannelHistoryRange(fetchPage, 1)
  assert.deepEqual(times(range), [3, 4, 5])
  assert.equal(range.nextCursor, null)
})
