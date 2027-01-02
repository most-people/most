import assert from 'node:assert/strict'
import test from 'node:test'
import { getFileSubtype } from '../../../../src/lib/filePreview'
import { filterHoldings, getMovedFiles } from './filesModel'
import type { MobileHolding } from '../../mobileCore/types'
import {
  canPreviewFile,
  formatPlaybackTime,
  getMimeType,
  getPreviewKind,
} from './previewModel'

test('the app and the desktop agree on what a file is', () => {
  for (const name of [
    ...['a.JPG', 'a.png', 'a.heic', 'a.svg', 'a.mp4', 'a.mov', 'a.mkv'],
    ...['a.mp3', 'a.flac', 'a.opus', 'a.txt', 'a.md', 'a.py', 'a.yaml'],
    ...['.gitignore', 'Dockerfile', 'README', 'dir.mp4/a.txt'],
  ]) {
    assert.equal(getPreviewKind(name), getFileSubtype(name), name)
  }
  assert.equal(getPreviewKind('Work/Report.DOCX'), 'docx')
  assert.equal(getPreviewKind('book.pdf'), 'pdf')
  assert.equal(getPreviewKind('a.zip'), 'unknown')
})

test('unknown files are tried only when small and not known to be binary', () => {
  assert.equal(canPreviewFile('movie.mp4', 5e9), true)
  assert.equal(canPreviewFile('LICENSE', 2000), true)
  assert.equal(canPreviewFile('disk.img', 5e9), false)
  assert.equal(canPreviewFile('sheet.xlsx', 2000), false)
  assert.equal(getMimeType('a.pdf'), 'application/pdf')
  assert.equal(getMimeType('a.nope'), 'application/octet-stream')
})

test('playback time', () => {
  assert.equal(formatPlaybackTime(Number.NaN), '0:00')
  assert.equal(formatPlaybackTime(65.9), '1:05')
  assert.equal(formatPlaybackTime(3605), '1:00:05')
})

test('moving keeps the file names and the filter finds starred files', () => {
  const holdings = [
    { cid: 'a', fileName: 'Old/a.txt', starred: true },
    { cid: 'b', fileName: 'b.txt' },
    { cid: 'c', fileName: 'c.txt' },
  ] as MobileHolding[]
  assert.deepEqual(getMovedFiles(holdings, ['a', 'b'], '/New/2026/'), [
    { cid: 'a', fileName: 'New/2026/a.txt' },
    { cid: 'b', fileName: 'New/2026/b.txt' },
  ])
  assert.deepEqual(getMovedFiles(holdings, ['a'], ''), [
    { cid: 'a', fileName: 'a.txt' },
  ])
  assert.deepEqual(
    filterHoldings(holdings, '', 'starred').map(item => item.cid),
    ['a']
  )
})
