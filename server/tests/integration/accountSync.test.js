import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { MostBoxEngine } from '../../src/index.js'
import { resolveChannelHandle } from '../../src/core/channelKeysV2.js'
import { chatAccountFromSeed } from '../../src/utils/chatIdentity.js'
import { calculateCid } from '../../src/core/cid.js'

const ADDRESS = `0x${'ab'.repeat(20)}`
const { syncKey } = chatAccountFromSeed(`0x${'11'.repeat(32)}`)
const otherKey = chatAccountFromSeed(`0x${'22'.repeat(32)}`).syncKey

async function waitFor(check, description) {
  const deadline = Date.now() + 10000
  while (Date.now() < deadline) {
    if (check()) return
    await new Promise(resolve => setTimeout(resolve, 20))
  }
  assert.fail(`Timed out waiting for ${description}`)
}

async function fixture(context) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-acct-sync-'))
  const engines = []
  const connections = []
  context.after(async () => {
    for (const connection of connections) connection.close()
    for (const engine of engines) await engine.stop()
    fs.rmSync(directory, { recursive: true, force: true })
  })
  return {
    directory,
    async engine(name = String(engines.length), options = {}) {
      const engine = new MostBoxEngine({
        dataPath: path.join(directory, name),
        disableNetwork: true,
        ...options,
      })
      engines.push(engine)
      await engine.start()
      return engine
    },
    connect(first, second) {
      const connection = first.replicateWith(second)
      connections.push(connection)
      return connection
    },
  }
}

describe('engine account sync', () => {
  it('syncs account state between two engines of the same account', async t => {
    const fx = await fixture(t)
    const first = await fx.engine()
    const second = await fx.engine()
    await first.registerAccountSync(ADDRESS, syncKey)
    await second.registerAccountSync(ADDRESS, syncKey)
    fx.connect(first, second)

    await first.appendAccountSyncEntry(ADDRESS, {
      kind: 'channel',
      id: 'room',
      data: { pinned: true },
    })
    await waitFor(
      () =>
        second
          .listAccountSyncEntries(ADDRESS, { kind: 'channel' })
          .some(entry => entry.id === 'room'),
      'the channel entry to reach the second engine'
    )
    assert.notEqual(
      first.getAccountSyncStatus(ADDRESS).deviceId,
      second.getAccountSyncStatus(ADDRESS).deviceId
    )
  })

  it('waits before trying again a file whose seeds are offline', async t => {
    const fx = await fixture(t)
    const engine = await fx.engine('offline', { downloadTimeout: 300 })
    // A file in the account list that no online node holds.
    const { cid } = await calculateCid(Buffer.from('nobody seeds this'))
    await engine.importUserData(ADDRESS, {
      type: 'mostbox.account-backup',
      schemaVersion: 1,
      ownerAddress: ADDRESS,
      profile: null,
      channels: [],
      files: [{ cid, fileName: 'offline.txt', size: 17 }],
    })
    const attempts = []
    const warn = console.warn
    console.warn = (...args) => {
      if (String(args[0]).includes('Keep-all download')) attempts.push(args[0])
      else warn(...args)
    }
    t.after(() => {
      console.warn = warn
    })
    await engine.registerAccountSync(ADDRESS, syncKey, { keepAllFiles: true })
    await waitFor(() => attempts.length > 0, 'the first keep-all attempt')
    await new Promise(resolve => setTimeout(resolve, 1500))
    assert.equal(attempts.length, 1)
  })

  it('does not fetch a file deleted while keep-all downloads others', async t => {
    const fx = await fixture(t)
    const engine = await fx.engine('deleted')
    const files = []
    for (const name of ['a.txt', 'b.txt', 'c.txt']) {
      const { cid } = await calculateCid(Buffer.from(name))
      files.push({ cid: cid.toString(), fileName: name, size: 5 })
    }
    await engine.importUserData(ADDRESS, {
      type: 'mostbox.account-backup',
      schemaVersion: 1,
      ownerAddress: ADDRESS,
      profile: null,
      channels: [],
      files,
    })
    const attempts = []
    let release
    const gate = new Promise(resolve => {
      release = resolve
    })
    engine.downloadFile = async link => {
      attempts.push(files.find(file => link.includes(file.cid)).cid)
      await gate
    }
    await engine.registerAccountSync(ADDRESS, syncKey, { keepAllFiles: true })
    await waitFor(() => attempts.length === 1, 'the first download')
    const [deleted, kept] = files
      .map(file => file.cid)
      .filter(cid => cid !== attempts[0])
    await engine.deletePublishedFile(deleted, { ownerAddress: ADDRESS })
    release()
    await waitFor(() => attempts.includes(kept), 'the file that was kept')
    await new Promise(resolve => setTimeout(resolve, 500))
    assert.equal(attempts.includes(deleted), false)
  })

  it('ignores a device registered with a different sync key', async t => {
    const fx = await fixture(t)
    const first = await fx.engine()
    const stranger = await fx.engine()
    await first.registerAccountSync(ADDRESS, syncKey)
    await stranger.registerAccountSync(ADDRESS, otherKey)
    fx.connect(first, stranger)
    await stranger.appendAccountSyncEntry(ADDRESS, {
      kind: 'channel',
      id: 'evil',
      data: {},
    })
    await new Promise(resolve => setTimeout(resolve, 600))
    assert.deepEqual(first.listAccountSyncEntries(ADDRESS), [])
    assert.equal(first.getAccountSyncStatus(ADDRESS).writerCores, 1)
  })

  it('keeps registrations across an engine restart', async t => {
    const fx = await fixture(t)
    const engine = await fx.engine('restart')
    await engine.registerAccountSync(ADDRESS, syncKey)
    await engine.appendAccountSyncEntry(ADDRESS, {
      kind: 'profile',
      id: 'self',
      data: { displayName: 'A' },
    })
    await engine.stop()
    await engine.start()
    assert.equal(engine.getAccountSyncStatus(ADDRESS).registered, true)
    assert.deepEqual(
      engine.listAccountSyncEntries(ADDRESS).map(entry => entry.data),
      [{ displayName: 'A' }]
    )
  })

  it('does not leak the sync key through the channel list or status', async t => {
    const fx = await fixture(t)
    const engine = await fx.engine()
    await engine.registerAccountSync(ADDRESS, syncKey)
    assert.equal(
      JSON.stringify(engine.getAccountSyncStatus(ADDRESS)).includes(syncKey),
      false
    )
  })
})

describe('engine account state sync', () => {
  async function pair(t) {
    const fx = await fixture(t)
    const first = await fx.engine()
    const second = await fx.engine()
    await first.registerAccountSync(ADDRESS, syncKey)
    await second.registerAccountSync(ADDRESS, syncKey)
    fx.connect(first, second)
    return { first, second }
  }

  const channelOf = (engine, channelId) =>
    engine
      .listChannels({ ownerAddress: ADDRESS })
      .find(channel => channel.channelId === channelId)

  it('propagates joining, remarks, pins, folds and leaving a channel', async t => {
    const { first, second } = await pair(t)
    const created = await first.createChannel('sync-room', 'group', {
      ownerAddress: ADDRESS,
      displayName: 'Alice',
    })
    await waitFor(
      () => channelOf(second, 'sync-room'),
      'the channel to appear on the second device'
    )

    first.setChannelPinned(created.channelKey, true, { ownerAddress: ADDRESS })
    first.setChannelRemark(created.channelKey, 'work', {
      ownerAddress: ADDRESS,
    })
    await waitFor(
      () =>
        channelOf(second, 'sync-room')?.pinned === true &&
        channelOf(second, 'sync-room')?.remark === 'work',
      'pin and remark to sync'
    )

    first.setChannelFolded(created.channelKey, true, { ownerAddress: ADDRESS })
    await waitFor(
      () => channelOf(second, 'sync-room')?.folded === true,
      'fold to sync'
    )
    first.setChannelFolded(created.channelKey, false, {
      ownerAddress: ADDRESS,
    })
    await waitFor(
      () => channelOf(second, 'sync-room')?.folded === false,
      'manual unfold to sync'
    )

    await second.leaveChannel(created.channelKey, { ownerAddress: ADDRESS })
    await waitFor(
      () => !channelOf(first, 'sync-room'),
      'the first device to follow the leave'
    )
  })

  it('keeps an existing remark when another device first publishes the same channel without one', async t => {
    const fx = await fixture(t)
    const first = await fx.engine()
    const second = await fx.engine()
    await first.registerAccountSync(ADDRESS, syncKey)
    const created = await first.createChannel('shared-room', 'group', {
      ownerAddress: ADDRESS,
      displayName: 'Alice',
    })
    first.setChannelRemark(created.channelKey, 'work', {
      ownerAddress: ADDRESS,
    })
    // 等第一台设备先发布带备注的记录，第二台的记录才一定更新（后写者胜出）。
    // 否则第一台的延迟对账可能晚于第二台，第二台的记录在合并中落败，下面永远等不到。
    await waitFor(
      () =>
        first
          .listAccountSyncEntries(ADDRESS, { kind: 'channel' })
          .some(entry => entry.data?.remark === 'work'),
      'the first device to publish its remark'
    )
    await second.createChannel('shared-room', 'group', {
      ownerAddress: ADDRESS,
      displayName: 'Alice',
    })
    await second.registerAccountSync(ADDRESS, syncKey)
    fx.connect(first, second)

    const firstDevice = first.getAccountSyncStatus(ADDRESS).deviceId
    await waitFor(
      () =>
        first
          .listAccountSyncEntries(ADDRESS, { kind: 'channel' })
          .some(entry => entry.deviceId !== firstDevice),
      'the second device entry to reach the first device'
    )
    await new Promise(resolve => setTimeout(resolve, 300))
    assert.equal(channelOf(first, 'shared-room')?.remark, 'work')
  })

  it('merges a guest without overriding what the account already has', async t => {
    const GUEST = `0x${'9e'.repeat(20)}`
    const fx = await fixture(t)
    const first = await fx.engine()
    const second = await fx.engine('second')
    const account = { ownerAddress: ADDRESS, displayName: 'Alice' }
    const guest = { ownerAddress: GUEST, displayName: 'Guest' }
    const published = (engine, id, deleted = false) =>
      engine
        .listAccountSyncEntries(ADDRESS, { kind: 'channel' })
        .some(entry => entry.data?.channelId === id) !== deleted

    // The account's other device: one group with a remark, one left group.
    await first.registerAccountSync(ADDRESS, syncKey)
    const shared = await first.createChannel('shared-room', 'group', account)
    first.setChannelRemark(shared.channelKey, 'work', account)
    const left = await first.createChannel('left-room', 'group', account)
    await waitFor(() => published(first, 'left-room'), 'the group to publish')
    await first.leaveChannel(left.channelKey, account)
    await waitFor(() => published(first, 'left-room', true), 'the leave')
    await waitFor(() => published(first, 'shared-room'), 'the shared group')

    for (const name of ['shared-room', 'left-room', 'guest-room']) {
      const { channelKey } = await second.createChannel(name, 'group', guest)
      second.setChannelRemark(channelKey, 'guest remark', guest)
      second.setChannelPinned(channelKey, true, guest)
    }
    const file = await second.publishFile(
      Buffer.from('guest file'),
      'guest.txt',
      guest
    )
    // Same name, other content: the guest's file is renamed, not refused.
    await second.publishFile(Buffer.from('mine'), 'guest.txt', account)

    // The other device's log arrives only after the merge.
    await second.registerAccountSync(ADDRESS, syncKey)
    assert.deepEqual(await second.mergeGuestData(GUEST, ADDRESS), {
      groups: 3,
      files: 1,
    })
    assert.deepEqual(await second.mergeGuestData(GUEST, ADDRESS), {
      groups: 0,
      files: 0,
    })
    assert.deepEqual(second.listChannels(guest), [])
    assert.deepEqual(second.listPublishedFiles(guest), [])
    await waitFor(() => published(second, 'guest-room'), 'the merged group')
    fx.connect(first, second)

    await waitFor(
      () =>
        [first, second].every(
          engine =>
            engine.listChannels(account).length === 3 &&
            channelOf(engine, 'shared-room')?.remark === 'work' &&
            channelOf(engine, 'left-room')?.remark === 'guest remark' &&
            channelOf(engine, 'guest-room')?.pinned === true
        ),
      'both devices to agree on the merged groups'
    )
    await waitFor(
      () =>
        first
          .listPublishedFiles(account)
          .some(item => item.cid === file.cid && item.fileName.includes('(1)')),
      'the guest file in the list of the other device'
    )

    // A leave after the merge is a real one.
    await first.leaveChannel(shared.channelKey, account)
    await first.leaveChannel(channelOf(first, 'guest-room').channelKey, account)
    await waitFor(
      () => second.listChannels(account).length === 1,
      'the second device to follow the leaves'
    )
  })

  it('propagates the profile and file metadata but not file content', async t => {
    const { first, second } = await pair(t)
    first.saveUserProfile(ADDRESS, { displayName: 'Alice Renamed' })
    const published = await first.publishFile(
      Buffer.from('sync me by cid'),
      'synced.txt',
      { ownerAddress: ADDRESS }
    )
    await waitFor(
      () => second.getUserProfile(ADDRESS)?.displayName === 'Alice Renamed',
      'the profile to sync'
    )
    await waitFor(
      () =>
        second
          .listPublishedFiles({ ownerAddress: ADDRESS })
          .some(file => file.cid === published.cid),
      'the file record to sync'
    )
    const record = second
      .listPublishedFiles({ ownerAddress: ADDRESS })
      .find(file => file.cid === published.cid)
    assert.equal(record.fileName, 'synced.txt')
    assert.equal(record.localAvailable, false)
    assert.ok(!second.listHoldings().some(item => item.cid === published.cid))
  })

  it('applies a batch of remote records with one update event, not one per record', async t => {
    const fx = await fixture(t)
    const first = await fx.engine()
    const second = await fx.engine()
    const count = 30
    await first.registerAccountSync(ADDRESS, syncKey)
    for (let i = 0; i < count; i++) {
      await first.createChannel(`batch-room-${i}`, 'group', {
        ownerAddress: ADDRESS,
        displayName: 'Alice',
      })
    }
    await second.registerAccountSync(ADDRESS, syncKey)
    let channelUpdates = 0
    second.on('user:metadata:updated', event => {
      if (event.scope === 'channels') channelUpdates += 1
    })
    fx.connect(first, second)

    await waitFor(
      () =>
        second
          .listChannels({ ownerAddress: ADDRESS })
          .filter(channel => channel.channelId.startsWith('batch-room-'))
          .length === count,
      'all channels to reach the second device'
    )
    assert.ok(
      channelUpdates <= 3,
      `expected a few batched updates, got ${channelUpdates}`
    )
  })

  it('settles instead of echoing changes back and forth', async t => {
    const { first, second } = await pair(t)
    const created = await first.createChannel('quiet-room', 'group', {
      ownerAddress: ADDRESS,
      displayName: 'Alice',
    })
    await waitFor(() => channelOf(second, 'quiet-room'), 'the channel to sync')
    first.setChannelPinned(created.channelKey, true, { ownerAddress: ADDRESS })
    await waitFor(
      () => channelOf(second, 'quiet-room')?.pinned === true,
      'the pin to sync'
    )
    await new Promise(resolve => setTimeout(resolve, 1500))
    const newest = engine =>
      Math.max(
        0,
        ...engine.listAccountSyncEntries(ADDRESS).map(e => e.updatedAt)
      )
    const before = [newest(first), newest(second)]
    await new Promise(resolve => setTimeout(resolve, 1500))
    assert.deepEqual([newest(first), newest(second)], before)
    assert.equal(newest(first), newest(second))
  })

  it('applies synced entries found while restarting, instead of dropping them', async t => {
    const fx = await fixture(t)
    const first = await fx.engine('crash-first')
    const second = await fx.engine('crash-second')
    await first.registerAccountSync(ADDRESS, syncKey)
    await second.registerAccountSync(ADDRESS, syncKey)
    const connection = fx.connect(first, second)
    await first.createChannel('crash-room', 'group', {
      ownerAddress: ADDRESS,
      displayName: 'Alice',
    })
    await waitFor(
      () => channelOf(second, 'crash-room'),
      'the channel to reach the second device'
    )

    // A crash after the entry was downloaded but before it was applied: the
    // log has it, the channel list does not.
    connection.close()
    await second.stop()
    const dataPath = path.join(fx.directory, 'crash-second')
    const file = path.join(dataPath, 'channels.json')
    const channels = JSON.parse(fs.readFileSync(file, 'utf8'))
    fs.writeFileSync(
      file,
      JSON.stringify(channels.filter(c => c.channelId !== 'crash-room'))
    )
    await second.start()

    await waitFor(
      () => channelOf(second, 'crash-room'),
      'the restarted device to apply the entry from its log'
    )
    await new Promise(resolve => setTimeout(resolve, 600))
    assert.ok(channelOf(first, 'crash-room'), 'no leave was synced back')
  })

  it('does not republish everything after a restart', async t => {
    const fx = await fixture(t)
    const engine = await fx.engine('republish')
    await engine.registerAccountSync(ADDRESS, syncKey)
    await engine.createChannel('stay-room', 'group', {
      ownerAddress: ADDRESS,
      displayName: 'Alice',
    })
    await waitFor(
      () => engine.listAccountSyncEntries(ADDRESS, { kind: 'channel' }).length,
      'the channel entry to be published'
    )
    const before = engine.listAccountSyncEntries(ADDRESS).map(e => e.updatedAt)
    await engine.stop()
    await engine.start()
    await new Promise(resolve => setTimeout(resolve, 1200))
    assert.deepEqual(
      engine.listAccountSyncEntries(ADDRESS).map(e => e.updatedAt),
      before
    )
  })
})

describe('engine account sync reconcile scope', () => {
  const OTHER_ADDRESS = `0x${'cd'.repeat(20)}`
  const settle = () => new Promise(resolve => setTimeout(resolve, 700))

  async function trackedEngine(t) {
    const fx = await fixture(t)
    const engine = await fx.engine()
    await engine.registerAccountSync(ADDRESS, syncKey)
    await engine.registerAccountSync(OTHER_ADDRESS, otherKey)
    const created = await engine.createChannel('scope-room', 'group', {
      ownerAddress: ADDRESS,
      displayName: 'Alice',
    })
    await settle()
    const exported = []
    const exportUserData = engine.exportUserData.bind(engine)
    engine.exportUserData = address => {
      exported.push(address)
      return exportUserData(address)
    }
    return { engine, created, exported }
  }

  it('does not join by ID a group whose ID leads to another key', async t => {
    const fx = await fixture(t)
    const first = await fx.engine()
    const second = await fx.engine()
    await first.registerAccountSync(ADDRESS, syncKey)
    await second.registerAccountSync(ADDRESS, syncKey)
    fx.connect(first, second)

    const { channelKey } = resolveChannelHandle('current-room')
    for (const [id, channelId] of [
      ['f'.repeat(64), 'old-room'],
      [channelKey, 'current-room'],
    ]) {
      await first.appendAccountSyncEntry(ADDRESS, {
        kind: 'channel',
        id,
        data: { channelId, type: 'group' },
      })
    }
    const joined = () =>
      second
        .listChannels({ ownerAddress: ADDRESS })
        .map(channel => channel.channelId)
    await waitFor(
      () => joined().includes('current-room'),
      'the current group to reach the second engine'
    )
    assert.deepEqual(joined(), ['current-room'])
  })

  it('reconciles only the account whose channel settings changed', async t => {
    const { engine, created, exported } = await trackedEngine(t)
    engine.setChannelRemark(created.channelKey, 'work', {
      ownerAddress: ADDRESS,
    })
    await settle()
    assert.deepEqual(exported, [ADDRESS])
  })

  it('skips saving and reconciling when a setting is unchanged', async t => {
    const { engine, created, exported } = await trackedEngine(t)
    const options = { ownerAddress: ADDRESS }
    engine.setChannelRemark(created.channelKey, 'work', options)
    engine.setChannelPinned(created.channelKey, true, options)
    engine.setChannelFolded(created.channelKey, true, options)
    await settle()
    exported.length = 0

    assert.equal(
      engine.setChannelRemark(created.channelKey, ' work ', options),
      'work'
    )
    assert.equal(
      engine.setChannelPinned(created.channelKey, true, options),
      true
    )
    assert.equal(
      engine.setChannelFolded(created.channelKey, true, options),
      true
    )
    await settle()
    assert.deepEqual(exported, [])
    const channel = engine
      .listChannels(options)
      .find(item => item.channelKey === created.channelKey)
    assert.equal(channel.remark, 'work')
    assert.equal(channel.pinned, true)
    assert.equal(channel.folded, true)
  })
})
