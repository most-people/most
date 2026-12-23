// Quick send (docs/protocol/v2/chat.md §8.4).
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  QUICK_SEND_AUTO_RECEIVE_BYTES,
  QUICK_SEND_AUTO_RECEIVE_WINDOW_MS,
  QUICK_SEND_KIND,
  QUICK_SEND_TEXT_MAX,
  buildQuickSendData,
  newQuickSendId,
  pageQuickSendItems,
  parseAutoReceived,
  platformFromNode,
  serializeAutoReceived,
  shouldAutoReceive,
  toQuickSendItem,
} from '../../src/core/quickSend.js'

const CID = 'bafkreigh2akiscaildcqabsyg3dfr6chu3fgpregiymsck7e7aqa4s52zy'
const LOCAL = 'a'.repeat(64)
const OTHER = 'b'.repeat(64)

function entry(id, updatedAt, data, deviceId = OTHER) {
  return {
    kind: QUICK_SEND_KIND,
    id,
    deviceId,
    updatedAt,
    deleted: false,
    data,
  }
}

function idOf(n) {
  return n.toString(16).padStart(32, '0')
}

const text = { type: 'text', text: 'hi', from: { platform: 'web' } }

describe('quick send data', () => {
  it('builds text and file data', () => {
    assert.deepEqual(
      buildQuickSendData({ type: 'text', text: 'hello', platform: 'android' }),
      { type: 'text', text: 'hello', from: { platform: 'android' } }
    )
    assert.deepEqual(
      buildQuickSendData({
        type: 'file',
        cid: CID,
        fileName: ' a.txt ',
        size: 5,
        platform: 'windows',
      }),
      {
        type: 'file',
        cid: CID,
        fileName: 'a.txt',
        size: 5,
        from: { platform: 'windows' },
      }
    )
  })

  it('rejects bad input', () => {
    const bad = [
      { type: 'text', text: '  ', platform: 'web' },
      {
        type: 'text',
        text: 'x'.repeat(QUICK_SEND_TEXT_MAX + 1),
        platform: 'web',
      },
      { type: 'text', text: 'x', platform: 'symbian' },
      { type: 'file', cid: 'nope', fileName: 'a', size: 1, platform: 'web' },
      { type: 'file', cid: CID, fileName: '', size: 1, platform: 'web' },
      { type: 'file', cid: CID, fileName: 'a', size: -1, platform: 'web' },
      { type: 'file', cid: CID, fileName: 'a', size: 1.5, platform: 'web' },
      { type: 'voice', platform: 'web' },
    ]
    for (const input of bad) {
      assert.throws(() => buildQuickSendData(input), {
        code: 'VALIDATION_ERROR',
      })
    }
    assert.doesNotThrow(() =>
      buildQuickSendData({
        type: 'text',
        text: 'x'.repeat(QUICK_SEND_TEXT_MAX),
        platform: 'web',
      })
    )
  })

  it('makes 32-hex ids and maps Node platforms', () => {
    assert.match(
      newQuickSendId(() => new Uint8Array(16).fill(255)),
      /^f{32}$/
    )
    assert.equal(platformFromNode('win32'), 'windows')
    assert.equal(platformFromNode('darwin'), 'macos')
    assert.equal(platformFromNode('linux'), 'linux')
    assert.equal(platformFromNode('android'), 'android')
  })
})

describe('quick send items', () => {
  it('ignores tombstones, other kinds and malformed entries', () => {
    assert.equal(
      toQuickSendItem({ ...entry(idOf(1), 1, text), deleted: true }),
      null
    )
    assert.equal(
      toQuickSendItem({ ...entry(idOf(1), 1, text), kind: 'file' }),
      null
    )
    assert.equal(toQuickSendItem(entry('short', 1, text)), null)
    assert.equal(toQuickSendItem(entry(idOf(1), 1, { type: 'text' })), null)
    const item = toQuickSendItem(entry(idOf(1), 7, text, LOCAL), LOCAL)
    assert.equal(item.mine, true)
    assert.equal(item.sentAt, 7)
    assert.equal(item.text, 'hi')
  })

  it('pages oldest first without losing items', () => {
    const entries = []
    // Two items share a timestamp: the cursor must not skip either.
    for (let n = 0; n < 250; n++) {
      entries.push(entry(idOf(n), 1000 + Math.floor(n / 2), text))
    }
    entries.push({ ...entry(idOf(999), 5000, text), deleted: true })
    const seen = []
    let before = null
    for (;;) {
      const page = pageQuickSendItems(entries, { before })
      assert.ok(page.items.length <= 100)
      seen.unshift(...page.items.map(item => item.id))
      if (!page.nextBefore) break
      before = page.nextBefore
    }
    assert.equal(seen.length, 250)
    assert.deepEqual(
      seen,
      entries.slice(0, 250).map(item => item.id)
    )
    assert.equal(pageQuickSendItems(entries, { limit: 3 }).items.length, 3)
  })
})

describe('quick send auto receive', () => {
  const now = 10 * QUICK_SEND_AUTO_RECEIVE_WINDOW_MS
  const file = (size, sentAt = now, deviceId = OTHER) =>
    toQuickSendItem(
      entry(
        idOf(1),
        sentAt,
        {
          type: 'file',
          cid: CID,
          fileName: 'a',
          size,
          from: { platform: 'web' },
        },
        deviceId
      ),
      LOCAL
    )

  it('fetches small, recent files from other devices only', () => {
    assert.equal(
      shouldAutoReceive(file(QUICK_SEND_AUTO_RECEIVE_BYTES), { now }),
      true
    )
    assert.equal(
      shouldAutoReceive(file(QUICK_SEND_AUTO_RECEIVE_BYTES + 1), { now }),
      false
    )
    assert.equal(
      shouldAutoReceive(file(1, now - QUICK_SEND_AUTO_RECEIVE_WINDOW_MS), {
        now,
      }),
      true
    )
    assert.equal(
      shouldAutoReceive(file(1, now - QUICK_SEND_AUTO_RECEIVE_WINDOW_MS - 1), {
        now,
      }),
      false
    )
    assert.equal(shouldAutoReceive(file(1, now, LOCAL), { now }), false)
    assert.equal(shouldAutoReceive(file(1), { now, held: true }), false)
    assert.equal(
      shouldAutoReceive(file(1), { now, received: new Map([[idOf(1), now]]) }),
      false
    )
    assert.equal(
      shouldAutoReceive(toQuickSendItem(entry(idOf(2), now, text), LOCAL), {
        now,
      }),
      false
    )
  })

  it('keeps the auto-received record only inside the window', () => {
    const fresh = now - 1000
    const old = now - QUICK_SEND_AUTO_RECEIVE_WINDOW_MS - 1
    const text = serializeAutoReceived(
      new Map([
        [idOf(1), fresh],
        [idOf(2), old],
      ]),
      now
    )
    assert.deepEqual(JSON.parse(text), { [idOf(1)]: fresh })
    const parsed = parseAutoReceived(
      JSON.stringify({ [idOf(1)]: fresh, [idOf(2)]: old, bad: now }),
      now
    )
    assert.deepEqual([...parsed], [[idOf(1), fresh]])
    for (const broken of ['', 'not json', '[]', 'null']) {
      assert.equal(parseAutoReceived(broken, now).size, 0)
    }
  })
})
