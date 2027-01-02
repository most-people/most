import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { it } from 'node:test'
import assert from 'node:assert/strict'
import b4a from 'b4a'
import createTestnet from 'hyperdht/testnet.js'
import { MobileP2PCore } from './mobile-core.mjs'
import {
  planFileMoves,
  planFolderRename,
  sanitizeLibraryName,
} from './file-library.mjs'

const account = {
  address: `0x${'d5'.repeat(20)}`,
  syncKey: `0x${'5d'.repeat(32)}`,
}

const files = [
  { cid: 'a', fileName: 'Photos/a.jpg' },
  { cid: 'b', fileName: 'Photos/2026/b.jpg' },
  { cid: 'c', fileName: 'Photos2/c.jpg' },
  { cid: 'd', fileName: 'a.jpg' },
  { cid: 's', fileName: 'Photos', folderShare: true },
]

it('keeps folders in names and no way out of them', () => {
  assert.equal(sanitizeLibraryName('Work\\2026/a.txt'), 'Work/2026/a.txt')
  assert.equal(sanitizeLibraryName('/a//b.txt/'), 'a/b.txt')
  assert.ok(!sanitizeLibraryName('x/../../etc/passwd').includes('..'))
  assert.equal(sanitizeLibraryName(''), 'mostbox-file')
})

it('renames a folder with everything in it and nothing next to it', () => {
  assert.deepEqual(planFolderRename(files, 'Photos', 'Album/All'), [
    { cid: 'a', fileName: 'Album/All/a.jpg' },
    { cid: 'b', fileName: 'Album/All/2026/b.jpg' },
  ])
  assert.deepEqual(planFolderRename(files, 'Photos', 'Photos'), [])
})

it('refuses empty, long and taken names without moving anything', () => {
  for (const fileName of ['', ' / ', '..', 'x'.repeat(256)]) {
    assert.throws(() => planFileMoves(files, [{ cid: 'd', fileName }]), {
      code: 'INVALID_FILE_NAME',
    })
  }
  const conflict = { code: 'FILE_NAME_CONFLICT' }
  assert.throws(
    () => planFileMoves(files, [{ cid: 'd', fileName: 'Photos/a.jpg' }]),
    conflict
  )
  assert.throws(
    () =>
      planFileMoves(files, [
        { cid: 'a', fileName: 'same.jpg' },
        { cid: 'b', fileName: 'same.jpg' },
      ]),
    conflict
  )
  // Trading places is not a clash, nor is a duplicate that was there before.
  assert.equal(
    planFileMoves(files, [
      { cid: 'a', fileName: 'a.jpg' },
      { cid: 'd', fileName: 'Photos/a.jpg' },
    ]).length,
    2
  )
  const twins = [
    { cid: 'x', fileName: 'same' },
    { cid: 'y', fileName: 'same' },
  ]
  assert.deepEqual(planFileMoves(twins, [{ cid: 'x', fileName: 'same' }]), [])
  assert.throws(
    () => planFileMoves(files, [{ cid: 'zz', fileName: 'z' }]),
    /not found/
  )
})

async function waitFor(check, description, timeout = 45000) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const value = check()
    if (value) return value
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  assert.fail(`Timed out waiting for ${description}`)
}

it('moves, folders and stars reach the other devices of the account', async t => {
  const testnet = await createTestnet(3)
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'most-library-'))
  const cores = []
  t.after(async () => {
    await Promise.allSettled(cores.map(core => core.stop()))
    await testnet.destroy()
    await fs.rm(directory, { recursive: true, force: true })
  })
  const start = async name => {
    const core = new MobileP2PCore({
      storagePath: path.join(directory, name),
      bootstrap: testnet.bootstrap,
    })
    cores.push(core)
    await core.start()
    await core.registerAccountSync(account)
    return core
  }
  const find = (core, cid) =>
    core.getSnapshot().holdings.find(item => item.cid === cid)

  const one = await start('one')
  const { holding, transfer } = await one.publishFile({
    name: 'Work/2026/plan.txt',
    contentBase64: b4a.toString(b4a.from('the plan'), 'base64'),
  })
  const { cid } = holding
  assert.equal(holding.fileName, 'Work/2026/plan.txt')
  assert.match(transfer.link, /filename=Work%2F2026%2Fplan\.txt$/)
  const exported = await one.exportHolding({ cid })
  assert.equal(path.basename(exported.filePath), 'plan.txt')

  // Listed on the other device in its folder, and changed from there while
  // that device does not hold it.
  const two = await start('two')
  await waitFor(
    () => find(two, cid)?.fileName === 'Work/2026/plan.txt',
    'the file to be listed'
  )
  assert.equal(find(two, cid).accountOnly, true)
  await two.renameFolder({ oldPath: 'Work', newPath: 'Office' })
  await two.setStarred({ cids: [cid], starred: true })
  await waitFor(
    () =>
      find(one, cid).fileName === 'Office/2026/plan.txt' &&
      find(one, cid).starred,
    'the folder and star to reach the holder'
  )

  // Downloading keeps the folder and the star on both.
  await two.downloadLink({ link: find(two, cid).shareLink })
  assert.equal(find(two, cid).fileName, 'Office/2026/plan.txt')
  assert.equal(find(two, cid).starred, true)
  await one.moveFiles({ files: [{ cid, fileName: 'plan.txt' }] })
  assert.equal(find(one, cid).starred, true)
  await waitFor(
    () => find(two, cid).fileName === 'plan.txt',
    'the move to reach the second holder'
  )
  assert.equal(find(two, cid).starred, true)
  await two.setStarred({ cids: [cid], starred: false })
  await waitFor(() => !find(one, cid).starred, 'the star to be removed')
  assert.equal(find(one, cid).fileName, 'plan.txt')

  // Kept after a restart.
  await one.stop()
  await one.start()
  assert.equal(find(one, cid).fileName, 'plan.txt')
  await waitFor(
    () => find(one, cid).localAvailable,
    'the content to be checked'
  )
})
