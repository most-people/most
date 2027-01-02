import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { it } from 'node:test'
import assert from 'node:assert/strict'
import b4a from 'b4a'
import createTestnet from 'hyperdht/testnet.js'
import { MobileP2PCore } from './mobile-core.mjs'
import { planFolderShare } from './file-library.mjs'

const account = {
  address: `0x${'e6'.repeat(20)}`,
  syncKey: `0x${'6e'.repeat(32)}`,
}

const big = b4a.alloc(3 * 1024 * 1024, 7)

async function waitFor(check, description, timeout = 45000) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const value = await check()
    if (value) return value
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  assert.fail(`Timed out waiting for ${description}`)
}

async function setup(t) {
  const testnet = await createTestnet(3)
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'most-folder-'))
  const cores = []
  t.after(async () => {
    await Promise.allSettled(cores.map(core => core.stop()))
    await testnet.destroy()
    await fs.rm(directory, { recursive: true, force: true })
  })
  return async (name, signedIn) => {
    const core = new MobileP2PCore({
      storagePath: path.join(directory, name),
      bootstrap: testnet.bootstrap,
    })
    cores.push(core)
    await core.start()
    if (signedIn) await core.registerAccountSync(account)
    return core
  }
}

const publish = async (core, name, content) =>
  (
    await core.publishFile({
      name,
      contentBase64: b4a.toString(b4a.from(content), 'base64'),
    })
  ).holding.cid

const shares = core =>
  core.getSnapshot().holdings.filter(holding => holding.folderShare)

const paths = async (core, link) =>
  (await core.inspectLink({ link })).files.map(file => file.path)

it('plans only what is in the folder and on this phone', () => {
  const files = [
    { cid: 'a', fileName: 'Work/2026/a.txt' },
    { cid: 'b', fileName: 'Work/2026/x/b.txt' },
    { cid: 'c', fileName: 'Work/20267/c.txt' },
    { cid: 's', fileName: 'Work/2026/s', folderShare: true },
    { cid: 'o', fileName: 'Other/o.txt', accountOnly: true },
    { cid: 'd', fileName: 'Twins/d.txt' },
    { cid: 'e', fileName: 'Twins/d.txt' },
  ]
  assert.deepEqual(planFolderShare(files, '/Work/2026/'), {
    path: 'Work/2026',
    files: [
      { cid: 'a', path: '2026/a.txt' },
      { cid: 'b', path: '2026/x/b.txt' },
    ],
  })
  for (const [folder, code] of [
    ['', 'FOLDER_EMPTY'],
    ['Nothing', 'FOLDER_EMPTY'],
    ['Other', 'FOLDER_FILES_MISSING'],
    ['Twins', 'FILE_NAME_CONFLICT'],
  ]) {
    assert.throws(() => planFolderShare(files, folder), { code })
  }
})

it('another phone opens and downloads a folder shared by a phone', async t => {
  const start = await setup(t)
  const one = await start('one')
  await publish(one, 'Work/Trip/day 1/a.txt', 'a')
  await publish(one, 'Work/Trip/b.txt', 'bb')
  await publish(one, 'Work/Trip/big.bin', big)
  await publish(one, 'Work/next to it.txt', 'no')
  const shared = await one.shareFolder({ path: 'Work/Trip' })
  assert.equal(shared.fileName, 'Work/Trip')
  const [share] = shares(one)
  assert.equal(share.cid, shared.cid)
  assert.equal(share.fileCount, 3)
  assert.equal(share.size, big.byteLength + 3)
  assert.equal(share.localAvailable, true)
  // Its own link opens as a folder here too, and is no file to export.
  const listed = ['b.txt', 'big.bin', 'day 1/a.txt']
  assert.deepEqual(await paths(one, shared.link), listed)
  await assert.rejects(one.exportHolding({ cid: shared.cid }), /shared folder/)

  const two = await start('two')
  const { files } = await two.inspectLink({ link: shared.link })
  assert.deepEqual(
    files.map(file => file.path),
    listed
  )
  await two.downloadLink({ link: shared.link, selectedFiles: files })
  assert.deepEqual(
    two
      .getSnapshot()
      .holdings.map(holding => holding.fileName)
      .sort(),
    ['Work/Trip/b.txt', 'Work/Trip/big.bin', 'Work/Trip/day 1/a.txt']
  )

  // Still served after a restart, with nothing but the saved records.
  await one.stop()
  await one.start()
  await waitFor(() => shares(one)[0].localAvailable, 'the list to be checked')
  const three = await start('three')
  assert.deepEqual(await paths(three, shared.link), listed)

  // Stopped: the list is gone from this phone, the files are not.
  await one.deleteHolding({ cid: shared.cid })
  assert.equal(shares(one).length, 0)
  assert.equal(one.getSnapshot().holdings.length, 4)
  await assert.rejects(
    three.inspectLink({ link: shared.link, timeout: 3000 }),
    /seed/i
  )
  // And it can be shared again under the same link.
  assert.equal((await one.shareFolder({ path: 'Work/Trip' })).cid, shared.cid)
  assert.deepEqual(await paths(three, shared.link), listed)
})

it('a folder has one link, which follows its content and the account', async t => {
  const start = await setup(t)
  const one = await start('one', true)
  await publish(one, 'Trip/a.txt', 'a')
  const first = await one.shareFolder({ path: 'Trip' })
  assert.equal((await one.shareFolder({ path: 'Trip' })).cid, first.cid)
  assert.equal(shares(one).length, 1)

  const two = await start('two', true)
  const listed = await waitFor(() => shares(two)[0], 'the share to be listed')
  assert.equal(listed.cid, first.cid)
  assert.equal(listed.kind, 'collection')
  assert.equal(listed.fileCount, 1)
  assert.equal(listed.accountOnly, true)
  // "Keep all" fetches the folder's files, not its list.
  assert.equal(two.getAccountSyncStatus(account).missingFiles, 1)
  await assert.rejects(two.shareFolder({ path: 'Trip' }), {
    code: 'FOLDER_FILES_MISSING',
  })

  await publish(one, 'Trip/b.txt', 'b')
  const second = await one.shareFolder({ path: 'Trip' })
  assert.notEqual(second.cid, first.cid)
  assert.deepEqual(
    shares(one).map(holding => holding.cid),
    [second.cid]
  )
  await waitFor(
    () => shares(two).length === 1 && shares(two)[0].cid === second.cid,
    'the new link to replace the old one'
  )

  // The same content under a new folder name keeps the link.
  await one.renameFolder({ oldPath: 'Trip', newPath: 'Journey' })
  assert.equal((await one.shareFolder({ path: 'Journey' })).cid, second.cid)
  assert.deepEqual(
    shares(one).map(holding => holding.fileName),
    ['Journey']
  )

  await one.deleteHolding({ cid: second.cid })
  assert.equal(shares(one).length, 0)
  await waitFor(() => shares(two).length === 0, 'the share to be removed')
})
