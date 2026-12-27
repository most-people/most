import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  clearStoredChatDrafts,
  getChatDraftStorageKey,
  getDraftAfterSend,
  readStoredChatDrafts,
  setChatDraft,
  storeChatDraft,
} from '../lib/chatDrafts.js'

function createStorage() {
  const values = new Map()
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  }
}

describe('chat drafts', () => {
  it('keeps one draft per chat and account', () => {
    const storage = createStorage()
    const ann = getChatDraftStorageKey('0xAA')
    const bob = getChatDraftStorageKey('0xbb')
    storeChatDraft(ann, 'one', 'hello', storage)
    storeChatDraft(ann, 'two', 'other', storage)
    storeChatDraft(bob, 'one', 'mine', storage)
    assert.deepEqual(readStoredChatDrafts(ann, storage), {
      one: 'hello',
      two: 'other',
    })
    storeChatDraft(ann, 'one', '', storage)
    assert.deepEqual(readStoredChatDrafts(ann, storage), { two: 'other' })
    clearStoredChatDrafts('0xaa', storage)
    assert.deepEqual(readStoredChatDrafts(ann, storage), {})
    assert.deepEqual(readStoredChatDrafts(bob, storage), { one: 'mine' })
  })

  it('ignores damaged storage', () => {
    const storage = createStorage()
    storage.setItem('key', '{broken')
    assert.deepEqual(readStoredChatDrafts('key', storage), {})
    storage.setItem('key', '{"one":1,"two":"ok","three":""}')
    assert.deepEqual(readStoredChatDrafts('key', storage), { two: 'ok' })
  })

  it('does not change drafts when the text is the same', () => {
    const drafts = { one: 'a' }
    assert.equal(setChatDraft(drafts, 'one', 'a'), drafts)
    assert.equal(setChatDraft(drafts, 'two', ''), drafts)
    assert.equal(setChatDraft(drafts, '', 'x'), drafts)
  })

  it('keeps text typed while a message was being sent', () => {
    assert.equal(getDraftAfterSend(' hello ', 'hello'), '')
    assert.equal(getDraftAfterSend('hello more', 'hello'), 'more')
    assert.equal(getDraftAfterSend('rewritten', 'hello'), 'rewritten')
  })
})
