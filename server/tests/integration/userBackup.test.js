import { it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { MostBoxEngine } from '../../src/index.js'
import {
  addressOf,
  defaultSigner,
  sendTestMessage,
} from '../helpers/signedMessage.js'

const alice = addressOf(defaultSigner)
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

async function engines(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-backup-v2-'))
  const started = []
  t.after(async () => {
    await Promise.allSettled(started.map(engine => engine.stop()))
    fs.rmSync(directory, { recursive: true, force: true })
  })
  return async name => {
    const engine = new MostBoxEngine({
      dataPath: path.join(directory, name),
      disableNetwork: true,
    })
    await engine.start()
    started.push(engine)
    return engine
  }
}

async function contents(engine, channelKey) {
  const page = await engine.getChannelHistory(channelKey, {
    ownerAddress: alice,
    limit: 100,
  })
  return page.messages.map(message => message.content)
}

async function sourceBackup(start, name) {
  const source = await start(name)
  await source.createChannel('backup-room', 'public', { ownerAddress: alice })
  for (const text of ['one', 'two', 'three']) {
    await sendTestMessage(source, 'backup-room', text, { ownerAddress: alice })
  }
  const backup = await source.exportUserBackup(alice)
  await source.stop()
  return backup
}

it('restores signed entries without core proofs (any implementation)', async t => {
  const start = await engines(t)
  const backup = await sourceBackup(start, 'node-a')
  assert.equal(backup.type, 'mostbox.account-backup')
  assert.equal(backup.schemaVersion, 2)
  const [channelKey] = Object.keys(backup.messages)
  assert.equal(backup.messages[channelKey].length, 3)
  assert.equal(backup.summary.entries, 3)

  const entriesOnly = structuredClone(backup)
  delete entriesOnly.cores
  const target = await start('node-b')
  const tampered = structuredClone(entriesOnly)
  tampered.messages[channelKey][1].body.content = 'forged'
  const firstImport = await target.importUserBackup(alice, tampered)
  assert.equal(firstImport.channelsAdded, 1)
  assert.equal(firstImport.entriesVerified, 2)
  assert.equal(firstImport.entriesRestored, 2)
  assert.equal(firstImport.entriesRejected, 1)
  assert.deepEqual(await contents(target, channelKey), ['one', 'three'])

  const secondImport = await target.importUserBackup(alice, entriesOnly)
  assert.equal(secondImport.entriesRestored, 1)
  assert.equal(secondImport.entriesRejected, 0)
  assert.deepEqual(await contents(target, channelKey), ['one', 'two', 'three'])
  const again = await target.importUserBackup(alice, entriesOnly)
  assert.equal(again.entriesRestored, 0)
  assert.equal(again.entriesVerified, 3)

  // A new message on the restored node merges with the restored history.
  await sendTestMessage(target, channelKey, 'four', { ownerAddress: alice })
  assert.deepEqual(await contents(target, channelKey), [
    'one',
    'two',
    'three',
    'four',
  ])
  const reexported = await target.exportUserBackup(alice)
  assert.equal(reexported.messages[channelKey].length, 4)
})

it('rebuilds every block of a longer writer core from proofs', async t => {
  // Regression: proofs asked for no Merkle path nodes, so from the third
  // block on the rebuild failed and history stayed local-only.
  const start = await engines(t)
  const source = await start('node-a')
  await source.createChannel('backup-room', 'public', { ownerAddress: alice })
  const texts = Array.from({ length: 10 }, (_, i) => `m${i}`)
  for (const text of texts) {
    await sendTestMessage(source, 'backup-room', text, { ownerAddress: alice })
  }
  const backup = await source.exportUserBackup(alice)
  await source.stop()
  const [channelKey] = Object.keys(backup.cores)

  const restorer = await start('node-b')
  const imported = await restorer.importUserBackup(alice, backup)
  assert.equal(imported.coreBlocksRestored, 10)
  assert.equal(imported.coreBlocksRejected, 0)
  assert.equal(imported.entriesRestored, 0)
  assert.deepEqual(await contents(restorer, channelKey), texts)
})

it('rebuilds writer cores from proofs and serves them after the original node is gone', async t => {
  const start = await engines(t)
  const backup = await sourceBackup(start, 'node-a')
  const [channelKey] = Object.keys(backup.cores)
  assert.ok(backup.cores[channelKey].length >= 1)

  const restorer = await start('node-b')
  const imported = await restorer.importUserBackup(alice, backup)
  assert.ok(imported.coreBlocksRestored >= 3)
  assert.equal(imported.coreBlocksRejected, 0)
  assert.equal(imported.entriesVerified, 3)
  // Everything is already readable from the rebuilt cores.
  assert.equal(imported.entriesRestored, 0)
  assert.deepEqual(await contents(restorer, channelKey), [
    'one',
    'two',
    'three',
  ])

  // A new member that never met node A gets the history from the restorer.
  const newcomer = await start('node-c')
  await newcomer.createChannel('backup-room', 'public')
  const link = restorer.replicateWith(newcomer)
  t.after(() => link.close())
  const read = async () =>
    (await newcomer.getChannelMessages('backup-room', { limit: 100 })).map(
      message => message.content
    )
  const deadline = Date.now() + 10000
  while (!(await read()).includes('three') && Date.now() < deadline) {
    await sleep(25)
  }
  assert.deepEqual(await read(), ['one', 'two', 'three'])
})

it('rejects tampered core proofs and mismatched core keys', async t => {
  const start = await engines(t)
  const backup = await sourceBackup(start, 'node-a')
  const [channelKey] = Object.keys(backup.cores)
  const tampered = structuredClone(backup)
  delete tampered.messages
  const [record] = tampered.cores[channelKey]
  // Forge the content of block 1 while keeping its Merkle proof.
  const block = record.proofs[1].block
  const value = JSON.parse(Buffer.from(block.value.hex, 'hex').toString())
  value.body.content = 'forged'
  block.value.hex = Buffer.from(JSON.stringify(value)).toString('hex')
  tampered.cores[channelKey].push({
    ...structuredClone(backup.cores[channelKey][0]),
    key: 'b'.repeat(64),
  })

  const target = await start('node-b')
  const result = await target.importUserBackup(alice, tampered)
  assert.equal(result.coreBlocksRejected, 1 + record.proofs.length)
  const visible = await contents(target, channelKey)
  assert.ok(!visible.includes('forged'))
  assert.ok(!visible.includes('two'))
})

it('rejects v1 backups and entries for channels the owner is not in', async t => {
  const start = await engines(t)
  const target = await start('node-c')
  await assert.rejects(
    target.importUserBackup(alice, {
      type: 'mostbox.account-backup',
      schemaVersion: 1,
      ownerAddress: alice,
      files: [],
      channels: [],
    }),
    /invalid account backup data/
  )
  const result = await target.importUserBackup(alice, {
    type: 'mostbox.account-backup',
    schemaVersion: 2,
    ownerAddress: alice,
    files: [],
    channels: [],
    messages: { ['a'.repeat(64)]: [{ type: 'signed' }] },
    cores: { ['a'.repeat(64)]: [{ key: 'c'.repeat(64), proofs: ['x'] }] },
  })
  assert.equal(result.entriesRestored, 0)
  assert.equal(result.entriesRejected, 1)
  assert.equal(result.coreBlocksRejected, 1)
})

it('restores file bytes from a backup directory only when the CID matches', async t => {
  const start = await engines(t)
  const source = await start('node-a')
  const bytes = Buffer.from('backup file bytes\n'.repeat(1000))
  const published = await source.publishFile(bytes, 'notes/report.txt', {
    ownerAddress: alice,
  })
  const backup = await source.exportUserBackup(alice)
  await source.stop()
  assert.equal(backup.files.length, 1)

  const target = await start('node-b')
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'most-backup-file-'))
  t.after(() => fs.rmSync(tempDir, { recursive: true, force: true }))
  const write = (name, content) => {
    const filePath = path.join(tempDir, name)
    fs.writeFileSync(filePath, content)
    return filePath
  }

  // Not in the account file list yet: rejected.
  await assert.rejects(
    target.restoreUserFile(alice, published.cid, write('early', bytes)),
    { name: 'ValidationError' }
  )
  await target.importUserBackup(alice, backup)
  const listed = await target.listPublishedFilesWithAvailability({
    ownerAddress: alice,
  })
  assert.equal(listed.length, 1)
  assert.notEqual(listed[0].localAvailable, true)

  // Wrong bytes: rejected, nothing recorded.
  const forged = Buffer.from(bytes)
  forged[10] ^= 1
  await assert.rejects(
    target.restoreUserFile(alice, published.cid, write('forged', forged)),
    { name: 'IntegrityError' }
  )
  assert.equal(
    target.listHoldings().some(item => item.cid === published.cid),
    false
  )

  const restored = await target.restoreUserFile(
    alice,
    published.cid,
    write('good', bytes)
  )
  assert.deepEqual(restored, {
    cid: published.cid,
    restored: true,
    alreadyPresent: false,
  })
  assert.equal(
    target.listHoldings().some(item => item.cid === published.cid),
    true
  )
  const after = await target.listPublishedFilesWithAvailability({
    ownerAddress: alice,
  })
  assert.equal(after.length, 1)
  assert.equal(after[0].fileName, 'notes/report.txt')
  assert.equal(after[0].localAvailable, true)
  const content = await target.readFileContent(published.cid, 0, bytes.length, {
    ownerAddress: alice,
  })
  assert.equal(content.content, bytes.toString('utf8'))

  const again = await target.restoreUserFile(
    alice,
    published.cid,
    write('again', bytes)
  )
  assert.equal(again.alreadyPresent, true)
})
