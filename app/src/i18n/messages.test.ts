import assert from 'node:assert/strict'
import test from 'node:test'
import { LOCALES } from './locales'
import { messageDefinitions, messages } from './messages'
import { translateMessage } from './translate'

test('all supported locales define every message', () => {
  const keys = Object.keys(messageDefinitions)

  assert.deepEqual(LOCALES, ['zh-CN', 'zh-TW', 'en'])
  for (const locale of LOCALES) {
    assert.deepEqual(Object.keys(messages[locale]), keys)
    for (const key of keys) {
      assert.ok(messages[locale][key as keyof (typeof messages)[typeof locale]])
    }
  }
})

test('message interpolation uses the selected locale', () => {
  assert.equal(
    translateMessage('files.details.peers', 'zh-TW', { count: 2 }),
    '2 個節點'
  )
  assert.equal(
    translateMessage('chat.unreadCount', 'en', { count: 3 }),
    '3 unread messages'
  )
  assert.equal(
    translateMessage('files.details.peers.one', 'en', { count: 1 }),
    '1 peer'
  )
})

test('simplified Chinese remains the default presentation locale', () => {
  assert.equal(translateMessage('nav.chat'), '聊天')
  assert.equal(translateMessage('nav.files'), '文件')
  assert.equal(translateMessage('node.seed.queued'), '队列中')
  assert.equal(translateMessage('node.seed.error'), '错误')
  assert.equal(translateMessage('files.section.library'), '文件库')
})
