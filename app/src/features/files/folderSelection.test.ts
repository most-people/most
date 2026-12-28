import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getDefaultSelection,
  getSelectedFiles,
  getTotalSize,
  togglePath,
} from './folderSelection'

const files = [
  { path: 'a.txt', cid: 'cid-a', size: 1, localAvailable: true },
  { path: 'sub/b.txt', cid: 'cid-b', size: 20, localAvailable: false },
  { path: 'sub/c.txt', cid: 'cid-c', size: 300, localAvailable: false },
]

test('selects the files the node lacks, or all when it has every file', () => {
  assert.deepEqual([...getDefaultSelection(files)], ['sub/b.txt', 'sub/c.txt'])
  const held = files.map(file => ({ ...file, localAvailable: true }))
  assert.equal(getDefaultSelection(held).size, 3)
})

test('toggles one path without changing the previous selection', () => {
  const before = new Set(['a.txt'])
  const after = togglePath(before, 'sub/b.txt')
  assert.deepEqual([...after], ['a.txt', 'sub/b.txt'])
  assert.deepEqual([...togglePath(after, 'a.txt')], ['sub/b.txt'])
  assert.deepEqual([...before], ['a.txt'])
})

test('reports the chosen files and their total size', () => {
  const chosen = getSelectedFiles(files, new Set(['sub/c.txt', 'a.txt']))
  assert.deepEqual(
    chosen.map(file => file.path),
    ['a.txt', 'sub/c.txt']
  )
  assert.equal(getTotalSize(chosen), 301)
  assert.equal(getTotalSize([]), 0)
})
