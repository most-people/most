import assert from 'node:assert/strict'
import test from 'node:test'
import {
  decodeUnknownFileText,
  splitTextPreview,
  trimPartialCharacter,
} from './textPreview'

test('unknown files accept UTF-8 text, including empty files and line breaks', () => {
  for (const text of ['', 'node_modules/\n.env\r\n', '\t备注：忽略缓存 😀']) {
    assert.equal(
      decodeUnknownFileText(new TextEncoder().encode(text).buffer),
      text
    )
  }
})

test('unknown files reject invalid UTF-8 and binary control characters', () => {
  for (const bytes of [[0xff, 0xfe], [65, 0, 66], [80, 75, 3, 4], [127]]) {
    assert.equal(decodeUnknownFileText(new Uint8Array(bytes).buffer), null)
  }
})

test('a file cut in the middle of a character still decodes', () => {
  const bytes = new TextEncoder().encode('a中😀')
  for (let length = 0; length <= bytes.length; length += 1) {
    const text = decodeUnknownFileText(
      trimPartialCharacter(bytes.subarray(0, length))
    )
    assert.ok(text !== null && 'a中😀'.startsWith(text), String(length))
  }
  assert.equal(trimPartialCharacter(bytes).length, bytes.length)
})

test('long text is split for the list without losing anything', () => {
  const lines = Array.from({ length: 2000 }, (_, index) => `line ${index}`)
  assert.equal(
    splitTextPreview(lines.join('\r\n')).join('\n'),
    lines.join('\n')
  )
  const oneLine = 'a' + '😀'.repeat(5000)
  const chunks = splitTextPreview(oneLine)
  assert.ok(chunks.length > 1)
  assert.equal(chunks.join(''), oneLine)
  assert.ok(chunks.every(chunk => chunk.isWellFormed()))
  assert.deepEqual(splitTextPreview(''), [''])
})
