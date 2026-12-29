import assert from 'node:assert/strict'
import { test } from 'node:test'
import { accountAvatarXml, avatarStyles, styleAvatarXml } from './styleAvatar'

test('style list matches the protocol registry', () => {
  assert.deepEqual(avatarStyles, [
    'lorelei',
    'jonna',
    'jonna-kids',
    'waves',
    'landscape',
  ])
})

test('renders registered styles from their seed', () => {
  for (const style of avatarStyles) {
    const xml = styleAvatarXml(`${style}:58a01484e4f893d4`)
    assert.ok(xml?.startsWith('<svg'))
    assert.equal(xml, styleAvatarXml(` ${style}:58a01484e4f893d4 `))
  }
  assert.notEqual(
    styleAvatarXml('lorelei:My_Seed-1'),
    styleAvatarXml('lorelei:other')
  )
})

test('leaves other values to the image path', () => {
  for (const value of [
    undefined,
    '',
    'https://example.com/a.png',
    'planets:0123456789abcdef',
    'gaze:0123456789abcdef',
    'constructor:0123456789abcdef',
    'lorelei:',
    'lorelei:has space',
    'lorelei:' + 'a'.repeat(65),
  ]) {
    assert.equal(styleAvatarXml(value), null)
  }
})

test('account avatars are stable per address', () => {
  const a = accountAvatarXml('0xabc')
  assert.match(a, /^<svg/)
  assert.equal(accountAvatarXml('0xabc'), a)
  assert.equal(accountAvatarXml('0xAbC'), a)
  assert.notEqual(accountAvatarXml('0xdef'), a)
})
