import { before, describe, it, test } from 'node:test'
import assert from 'node:assert'
import {
  avatarStyles,
  createAddressAvatar,
  createRandomAvatarValue,
  createStyleAvatarValue,
  generateAvatar,
  getRandomAvatarStyle,
  getStyleAvatarSeed,
  isRandomAvatarValue,
  loadAvatarStyle,
  subscribeAvatarStyles,
} from '../../src/utils/avatar.js'

test('a style still loading shows the address avatar, then itself', async () => {
  const address = '0x' + 'cd'.repeat(20)
  const value = 'waves:0123456789abcdef'
  let notified = 0
  const unsubscribe = subscribeAvatarStyles(() => {
    notified += 1
  })
  assert.equal(generateAvatar(address, value), createAddressAvatar(address))
  assert.equal(generateAvatar('', value), '/avatar.png')
  await loadAvatarStyle('waves')
  unsubscribe()
  assert.ok(notified >= 1)
  assert.ok(generateAvatar(address, value).startsWith('data:image/svg+xml'))
  assert.notEqual(generateAvatar(address, value), createAddressAvatar(address))
})

test('one account has one address avatar, however its address is written', () => {
  const address = '0x' + 'aB'.repeat(20)
  assert.equal(
    createAddressAvatar(address),
    createAddressAvatar(address.toLowerCase())
  )
})

describe('generateAvatar', () => {
  before(() => Promise.all(avatarStyles.map(loadAvatarStyle)))

  it('returns default image for empty address', () => {
    const result = generateAvatar('')
    assert.strictEqual(result, '/avatar.png')
  })

  it('returns default image for null address', () => {
    const result = generateAvatar(null)
    assert.strictEqual(result, '/avatar.png')
  })

  it('returns a data URI for valid address', () => {
    const result = generateAvatar('0x1234567890abcdef')
    assert.ok(result.startsWith('data:image/svg+xml'))
  })

  it('keeps the style list in step with the protocol registry', () => {
    // docs/protocol/v2/chat.md §6.3; app/src/ui/styleAvatar.ts asserts the same.
    assert.deepStrictEqual(avatarStyles, [
      'lorelei',
      'jonna',
      'jonna-kids',
      'waves',
      'landscape',
    ])
  })

  it('creates random avatar values in every style', () => {
    for (const style of avatarStyles) {
      const avatar = createRandomAvatarValue(style)
      assert.match(avatar, new RegExp(`^${style}:[0-9a-f]{16}$`))
      assert.ok(isRandomAvatarValue(avatar))
      assert.strictEqual(getRandomAvatarStyle(avatar), style)
      assert.notStrictEqual(avatar, createRandomAvatarValue(style))

      const result = generateAvatar('0x1234567890abcdef', avatar)
      assert.ok(result.startsWith('data:image/svg+xml'))
      assert.strictEqual(result, generateAvatar('0x9999999999999999', avatar))
    }
    assert.notStrictEqual(
      generateAvatar('', 'lorelei:0123456789abcdef'),
      generateAvatar('', 'waves:0123456789abcdef')
    )
    assert.throws(() => createRandomAvatarValue('adventurer'))
  })

  it('uses a given seed such as the address for a style', () => {
    const address = '0xabcdef0123456789abcdef0123456789abcdef01'
    const avatar = createStyleAvatarValue('lorelei', address)
    assert.strictEqual(avatar, 'lorelei:' + address)
    assert.ok(isRandomAvatarValue(avatar))
    assert.strictEqual(getStyleAvatarSeed(avatar), address)
    assert.strictEqual(
      createStyleAvatarValue('waves', getStyleAvatarSeed('jonna:My_Seed-1')),
      'waves:My_Seed-1'
    )
    assert.strictEqual(getStyleAvatarSeed('https://example.com/a.png'), '')
    assert.ok(isRandomAvatarValue('jonna:My_Seed-1'))
    assert.throws(() => createStyleAvatarValue('lorelei', ''))
    assert.throws(() => createStyleAvatarValue('lorelei', 'has space'))
    assert.throws(() => createStyleAvatarValue('critters', address))
  })

  it('passes other avatar values through unchanged', () => {
    for (const value of [
      'planets:xyz',
      'lorelei:',
      'lorelei:has space',
      'lorelei:' + 'a'.repeat(65),
      'planets:0123456789abcdef0',
      'adventurer:0123456789abcdef',
      'planets:0123456789abcdef',
      'thumbs:0123456789abcdef',
      'critters:0123456789abcdef',
      'pixel-art:0123456789abcdef',
      'sprouts:0123456789abcdef',
      'gaze:0123456789abcdef',
      'constructor:0123456789abcdef',
      'https://example.com/a.png',
    ]) {
      assert.strictEqual(isRandomAvatarValue(value), false)
      assert.strictEqual(generateAvatar('0x1234567890abcdef', value), value)
    }
  })

  it('produces consistent avatar for same address', () => {
    const addr = '0xabcdef1234567890'
    const avatar1 = generateAvatar(addr)
    const avatar2 = generateAvatar(addr)
    assert.strictEqual(avatar1, avatar2)
  })

  it('produces different avatars for different addresses', () => {
    const avatar1 = generateAvatar('0x1111111111111111')
    const avatar2 = generateAvatar('0x2222222222222222')
    assert.notStrictEqual(avatar1, avatar2)
  })

  it('renders a non-empty SVG for an address', () => {
    const result = generateAvatar('0x1234567890abcdef')
    const svg = decodeURIComponent(result.slice(result.indexOf(',') + 1))

    assert.match(svg, /^<svg\b/)
    assert.match(svg, /<(?:path|circle|rect)\b/)
  })
})

test('retired built-in avatar paths fall back to the address avatar', () => {
  const address = '0x' + 'ab'.repeat(20)
  for (const value of [
    '/avatars/default/panda.svg',
    ' /avatars/default/snow-mountain.svg ',
  ]) {
    assert.equal(generateAvatar(address, value), createAddressAvatar(address))
  }
  assert.equal(generateAvatar('', '/avatars/default/owl.svg'), '/avatar.png')
  assert.equal(
    generateAvatar(address, 'https://example.com/me.png'),
    'https://example.com/me.png'
  )
})
