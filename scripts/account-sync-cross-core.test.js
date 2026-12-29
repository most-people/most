// Account sync between the desktop engine and the mobile built-in core
// (docs/protocol/v2/chat.md §8): the same account signed in on both. Groups
// and file records cross in both directions; a group left on one device is
// left on the other; with keep-all-files on, each device downloads by CID the
// files it does not hold. Local hyperdht testnet only.
import { it } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import Hyperswarm from 'hyperswarm'
import createTestnet from 'hyperdht/testnet.js'
import { MostBoxEngine } from '../server/src/index.js'
import { MobileP2PCore } from '../app/backend/mobile-core.mjs'
import { chatAccountFromSeed } from '../server/src/utils/chatIdentity.js'
import {
  encodeChannelCredential,
  resolveChannelHandle,
} from '../server/src/core/channelKeysV2.js'

const ADDRESS = `0x${'ab'.repeat(20)}`
const { syncKey } = chatAccountFromSeed(`0x${'6c'.repeat(32)}`)

async function waitFor(check, description, timeoutMs = 90000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await check()) return
    await new Promise(resolve => setTimeout(resolve, 200))
  }
  assert.fail(`Timed out waiting for ${description}`)
}

it(
  'desktop engine and mobile core sync groups and file records for one account',
  { timeout: 240000 },
  async t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-acct-x-'))
    const testnet = await createTestnet(3)
    const bootstrap = testnet.bootstrap
    const nodes = []
    t.after(async () => {
      await Promise.allSettled(nodes.map(node => node.stop()))
      await testnet.destroy()
      fs.rmSync(directory, { recursive: true, force: true })
    })

    const desktop = new MostBoxEngine({
      dataPath: path.join(directory, 'desktop'),
      bootstrap,
    })
    await desktop.start()
    nodes.push(desktop)
    const mobile = new MobileP2PCore({
      storagePath: path.join(directory, 'mobile'),
      createSwarm: options => new Hyperswarm({ ...options, bootstrap }),
    })
    await mobile.start()
    nodes.push(mobile)

    // Desktop side: a group and a published file before the phone signs in.
    const desktopGroup = encodeChannelCredential(randomBytes(32))
    await desktop.createChannel(desktopGroup, 'group', {
      ownerAddress: ADDRESS,
    })
    const desktopFile = path.join(directory, 'from-desktop.txt')
    fs.writeFileSync(desktopFile, 'a file published on the desktop')
    const published = await desktop.publishFile(
      desktopFile,
      'from-desktop.txt',
      { ownerAddress: ADDRESS }
    )
    await desktop.registerAccountSync(ADDRESS, syncKey)
    await mobile.registerAccountSync({ address: ADDRESS, syncKey })

    // Desktop → phone: the group is joined, the file shows as not held.
    await waitFor(
      () =>
        mobile
          .listChannels()
          .some(
            channel =>
              channel.channelKey ===
              resolveChannelHandle(desktopGroup).channelKey
          ),
      'the desktop group to reach the phone'
    )
    await waitFor(
      () =>
        mobile
          .getSnapshot()
          .holdings.some(
            item => item.cid === published.cid && item.localAvailable === false
          ),
      'the desktop file record to reach the phone'
    )
    const listed = mobile
      .getSnapshot()
      .holdings.find(item => item.cid === published.cid)
    assert.equal(listed.fileName, 'from-desktop.txt')

    // Phone → desktop: a group made on the phone and a file it publishes.
    const phoneGroup = encodeChannelCredential(randomBytes(32))
    await mobile.createChannel({ name: phoneGroup, type: 'group' })
    const phoneFile = await mobile.publishFile({
      contentBase64: Buffer.from('a file published on the phone').toString(
        'base64'
      ),
      name: 'from-phone.txt',
    })
    await waitFor(
      () =>
        desktop
          .listChannels({ ownerAddress: ADDRESS })
          .some(channel => channel.channelId === phoneGroup),
      'the phone group to reach the desktop'
    )
    await waitFor(
      () =>
        desktop
          .exportUserData(ADDRESS)
          .files.some(file => file.cid === phoneFile.holding.cid),
      'the phone file record to reach the desktop'
    )

    // Keep all files: each device downloads, by CID, what it does not hold.
    await mobile.registerAccountSync({
      address: ADDRESS,
      syncKey,
      keepAllFiles: true,
    })
    await desktop.registerAccountSync(ADDRESS, syncKey, { keepAllFiles: true })
    await waitFor(
      () =>
        mobile
          .getSnapshot()
          .holdings.some(
            item => item.cid === published.cid && item.localAvailable === true
          ),
      'the phone to keep the desktop file'
    )
    await waitFor(
      () => desktop.getAccountSyncStatus(ADDRESS).missingFiles === 0,
      'the desktop to keep the phone file'
    )
    assert.equal(
      mobile.getAccountSyncStatus({ address: ADDRESS }).missingFiles,
      0
    )
    assert.equal(desktop.getAccountSyncStatus(ADDRESS).keepAllFiles, true)

    // A file deleted on the phone stays deleted there: keeping all files
    // does not fetch it again, until the user downloads it again.
    await mobile.deleteHolding({ cid: published.cid })
    assert.equal(
      mobile.getAccountSyncStatus({ address: ADDRESS }).missingFiles,
      0
    )
    await mobile.registerAccountSync({
      address: ADDRESS,
      syncKey,
      keepAllFiles: true,
    })
    await new Promise(resolve => setTimeout(resolve, 3000))
    assert.ok(
      !mobile
        .getSnapshot()
        .holdings.some(
          item => item.cid === published.cid && item.localAvailable === true
        ),
      'the deleted file was fetched again'
    )
    await mobile.downloadLink({
      link: `most://${published.cid}?filename=from-desktop.txt`,
    })
    assert.equal(
      mobile.getAccountSyncStatus({ address: ADDRESS }).missingFiles,
      0
    )

    // Leaving the desktop group on the desktop leaves it on the phone.
    await desktop.leaveChannel(desktopGroup, { ownerAddress: ADDRESS })
    await waitFor(
      () =>
        !mobile
          .listChannels()
          .some(
            channel =>
              channel.channelKey ===
              resolveChannelHandle(desktopGroup).channelKey
          ),
      'the left group to be left on the phone'
    )

    // Deleting, on the phone, a file only in the account's list removes the
    // record on every device, the desktop's list included; the desktop keeps
    // the content and goes on seeding it.
    await mobile.registerAccountSync({
      address: ADDRESS,
      syncKey,
      keepAllFiles: false,
    })
    const onlyDesktopPath = path.join(directory, 'only-desktop.txt')
    fs.writeFileSync(onlyDesktopPath, 'a file only the desktop holds')
    const onlyDesktop = await desktop.publishFile(
      onlyDesktopPath,
      'only-desktop.txt',
      { ownerAddress: ADDRESS }
    )
    await waitFor(
      () =>
        mobile
          .getSnapshot()
          .holdings.find(item => item.cid === onlyDesktop.cid),
      'the desktop-only file record to reach the phone'
    )
    const accountOnlyOnPhone = mobile
      .getSnapshot()
      .holdings.find(item => item.cid === onlyDesktop.cid)
    assert.equal(accountOnlyOnPhone?.accountOnly, true)
    await mobile.deleteHolding({ cid: onlyDesktop.cid })
    assert.ok(
      !mobile.getSnapshot().holdings.some(item => item.cid === onlyDesktop.cid)
    )
    await waitFor(
      () =>
        !desktop
          .listAccountSyncEntries(ADDRESS, { kind: 'file' })
          .some(entry => entry.id === onlyDesktop.cid),
      'the record removal to reach the desktop'
    )
    await waitFor(
      () =>
        !desktop
          .exportUserData(ADDRESS)
          .files.some(file => file.cid === onlyDesktop.cid),
      'the record to leave the desktop list'
    )
    assert.ok(
      desktop.listHoldings().some(item => item.cid === onlyDesktop.cid),
      'the desktop keeps seeding the content'
    )
    await assert.rejects(
      mobile.deleteHolding({ cid: onlyDesktop.cid }),
      /not available/
    )

    assert.equal(desktop.getAccountSyncStatus(ADDRESS).devices, 2)
    assert.equal(desktop.getAccountSyncStatus(ADDRESS).writerCores, 2)
    assert.equal(
      mobile.getAccountSyncStatus({ address: ADDRESS }).writerCores,
      2
    )
  }
)

it(
  'the mobile core applies synced groups found while it restarts',
  { timeout: 240000 },
  async t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-acct-x-'))
    const testnet = await createTestnet(3)
    const bootstrap = testnet.bootstrap
    const nodes = []
    t.after(async () => {
      await Promise.allSettled(nodes.map(node => node.stop()))
      await testnet.destroy()
      fs.rmSync(directory, { recursive: true, force: true })
    })

    const desktop = new MostBoxEngine({
      dataPath: path.join(directory, 'desktop'),
      bootstrap,
    })
    await desktop.start()
    nodes.push(desktop)
    const mobilePath = path.join(directory, 'mobile')
    const startMobile = async () => {
      const mobile = new MobileP2PCore({
        storagePath: mobilePath,
        createSwarm: options => new Hyperswarm({ ...options, bootstrap }),
      })
      await mobile.start()
      nodes.push(mobile)
      return mobile
    }
    let mobile = await startMobile()
    await desktop.registerAccountSync(ADDRESS, syncKey)
    await mobile.registerAccountSync({ address: ADDRESS, syncKey })

    const group = encodeChannelCredential(randomBytes(32))
    const { channelKey } = resolveChannelHandle(group)
    await desktop.createChannel(group, 'group', { ownerAddress: ADDRESS })
    const hasGroup = () =>
      mobile.listChannels().some(channel => channel.channelKey === channelKey)
    await waitFor(hasGroup, 'the group to reach the phone')

    // A crash after the entry was downloaded but before it was applied: the
    // log has it, the channel list does not.
    await mobile.stop()
    const file = path.join(mobilePath, 'mobile-channels.json')
    const channels = JSON.parse(fs.readFileSync(file, 'utf8'))
    fs.writeFileSync(
      file,
      JSON.stringify(channels.filter(item => item.channelKey !== channelKey))
    )
    mobile = await startMobile()
    await waitFor(hasGroup, 'the restarted phone to apply the entry', 30000)
  }
)

it(
  'keeps every file of the account when several share a name',
  { timeout: 240000 },
  async t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-acct-x-'))
    const testnet = await createTestnet(3)
    const bootstrap = testnet.bootstrap
    const nodes = []
    t.after(async () => {
      await Promise.allSettled(nodes.map(node => node.stop()))
      await testnet.destroy()
      fs.rmSync(directory, { recursive: true, force: true })
    })

    const desktop = new MostBoxEngine({
      dataPath: path.join(directory, 'desktop'),
      bootstrap,
    })
    await desktop.start()
    nodes.push(desktop)
    const mobile = new MobileP2PCore({
      storagePath: path.join(directory, 'mobile'),
      createSwarm: options => new Hyperswarm({ ...options, bootstrap }),
    })
    await mobile.start()
    nodes.push(mobile)
    await mobile.registerAccountSync({ address: ADDRESS, syncKey })

    // The phone lets different files share a name.
    const cids = []
    for (const content of ['first photo', 'second photo', 'third photo']) {
      const { holding } = await mobile.publishFile({
        contentBase64: Buffer.from(content).toString('base64'),
        name: 'photo.txt',
      })
      cids.push(holding.cid)
    }
    await desktop.registerAccountSync(ADDRESS, syncKey, { keepAllFiles: true })
    const files = () => desktop.exportUserData(ADDRESS).files
    await waitFor(
      () => files().length === cids.length,
      'the file records to reach the desktop'
    )
    await waitFor(
      () => desktop.getAccountSyncStatus(ADDRESS).missingFiles === 0,
      'the desktop to keep every file',
      30000
    )
    const held = desktop.listHoldings().map(item => item.cid)
    assert.deepEqual(
      cids.filter(cid => !held.includes(cid)),
      []
    )
    // Downloading does not rename the account's files.
    assert.deepEqual(
      files()
        .map(file => [file.cid, file.fileName])
        .sort(),
      cids.map(cid => [cid, 'photo.txt']).sort()
    )

    // Other content still cannot be added under a name in use.
    const other = path.join(directory, 'other.txt')
    fs.writeFileSync(other, 'not in the account yet')
    await assert.rejects(
      desktop.publishFile(other, 'photo.txt', { ownerAddress: ADDRESS }),
      /同名文件/
    )
  }
)
