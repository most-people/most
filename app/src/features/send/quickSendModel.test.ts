import assert from 'node:assert/strict'
import test from 'node:test'
import { isPreviewableImage, startsTimeGroup } from './quickSendModel'

test('only pictures every phone can show get a preview', () => {
  for (const name of ['a.jpg', 'B.JPEG', 'c.d.png', 'e.webp', 'f.gif'])
    assert.equal(isPreviewableImage(name), true, name)
  for (const name of ['a.heic', 'b.svg', 'jpg', 'photo.jpg.zip', ''])
    assert.equal(isPreviewableImage(name), false, name)
})

test('time is shown once for items sent close together', () => {
  const at = (hour: number, minute: number, day = 5) => ({
    sentAt: new Date(2026, 0, day, hour, minute).getTime(),
  })
  assert.equal(startsTimeGroup(at(9, 0)), true)
  assert.equal(startsTimeGroup(at(9, 4), at(9, 0)), false)
  assert.equal(startsTimeGroup(at(9, 5), at(9, 0)), true)
  assert.equal(startsTimeGroup(at(0, 1, 6), at(23, 59)), true)
})
