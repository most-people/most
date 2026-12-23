import { afterEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import Corestore from 'corestore'
import { AccountSync } from '../../src/node/accountSync.js'
import { deriveAccountSyncTopic } from '../../src/utils/accountSync.js'
import { chatAccountFromSeed } from '../../src/utils/chatIdentity.js'

const SEED = '0x' + '11'.repeat(32)
const OTHER_SEED = '0x' + '22'.repeat(32)
const ADDRESS = '0x' + 'ab'.repeat(20)
const { syncKey } = chatAccountFromSeed(SEED)
const cleanups = []

afterEach(async () => {
  while (cleanups.length) await cleanups.pop()()
})

async function createNode({ dir, now } = {}) {
  const root =
    dir || fs.mkdtempSync(path.join(os.tmpdir(), 'most-account-sync-'))
  // 与引擎一致：所有节点共用固定 primaryKey，所以 core 名字必须带每设备随机数。
  const store = new Corestore(root, {
    primaryKey: Buffer.alloc(32).fill('most-box-global-shared-seed-v1'),
    unsafe: true,
  })
  await store.ready()
  const sync = new AccountSync({ store, dataPath: root, now })
  if (!dir) {
    cleanups.push(async () => fs.rmSync(root, { recursive: true, force: true }))
  }
  cleanups.push(async () => {
    await sync.stop()
    await store.close()
  })
  return { root, store, sync }
}

/** 把两个节点连起来：core 复制走 store.replicate，hello 走内存里的聊天流。 */
function connect(a, b) {
  const left = a.store.replicate(true, { live: true })
  const right = b.store.replicate(false, { live: true })
  left.on('error', () => {})
  right.on('error', () => {})
  left.pipe(right).pipe(left)
  const streamFor = (from, to) => {
    const stream = new EventEmitter()
    stream.write = line => {
      void to.sync.handleMessage(null, JSON.parse(line))
      return true
    }
    from.sync.attachStream(stream)
    return stream
  }
  streamFor(a, b)
  streamFor(b, a)
  cleanups.push(async () => {
    left.destroy()
    right.destroy()
  })
}

async function waitFor(check, timeout = 10000) {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    const value = check()
    if (value) return value
    await new Promise(resolve => setTimeout(resolve, 20))
  }
  throw new Error('condition not met in time')
}

describe('AccountSync (single node)', () => {
  it('registers idempotently, rejects a conflicting key and validates input', async () => {
    const node = await createNode()
    const first = await node.sync.register(ADDRESS, syncKey)
    assert.equal(first.registered, true)
    assert.equal(first.topic, deriveAccountSyncTopic(syncKey))
    assert.deepEqual(await node.sync.register(ADDRESS, syncKey), first)
    await assert.rejects(
      node.sync.register(ADDRESS, chatAccountFromSeed(OTHER_SEED).syncKey),
      /different sync key/
    )
    await assert.rejects(node.sync.register('nope', syncKey), /address/)
    await assert.rejects(
      node.sync.register('0x' + 'cd'.repeat(20), 'zz'),
      /sync key/
    )
    assert.deepEqual(node.sync.status('0x' + '00'.repeat(20)), {
      registered: false,
    })
  })

  it('merges writes by last writer and keeps tombstones from resurrecting', async () => {
    const node = await createNode({ now: () => 1000 })
    await node.sync.register(ADDRESS, syncKey)
    await node.sync.append(ADDRESS, {
      kind: 'channel',
      id: 'room',
      data: { pinned: false },
    })
    await node.sync.append(ADDRESS, {
      kind: 'channel',
      id: 'room',
      data: { pinned: true },
    })
    await node.sync.append(ADDRESS, { kind: 'channel', id: 'gone', data: {} })
    await node.sync.append(ADDRESS, {
      kind: 'channel',
      id: 'gone',
      deleted: true,
    })
    const entries = node.sync.list(ADDRESS, { kind: 'channel' })
    assert.deepEqual(
      entries.map(entry => [entry.id, entry.data]),
      [['room', { pinned: true }]]
    )
    assert.equal(node.sync.status(ADDRESS).entries, 1)
  })

  it('strictly increases updatedAt even when the clock does not advance', async () => {
    const node = await createNode({ now: () => 5000 })
    await node.sync.register(ADDRESS, syncKey)
    const a = await node.sync.append(ADDRESS, { kind: 'k', id: 'i', data: 1 })
    const b = await node.sync.append(ADDRESS, { kind: 'k', id: 'i', data: 2 })
    assert.ok(b.updatedAt > a.updatedAt)
    assert.equal(node.sync.list(ADDRESS)[0].data, 2)
  })

  it('restores registrations and state after a restart', async () => {
    const first = await createNode()
    await first.sync.register(ADDRESS, syncKey)
    await first.sync.append(ADDRESS, {
      kind: 'channel',
      id: 'room',
      data: { n: 1 },
    })
    await first.sync.stop()
    await first.store.close()

    const second = await createNode({ dir: first.root })
    await second.sync.start()
    assert.equal(second.sync.status(ADDRESS).registered, true)
    assert.deepEqual(
      second.sync.list(ADDRESS).map(entry => entry.data),
      [{ n: 1 }]
    )
    assert.equal(
      fs
        .readFileSync(path.join(first.root, 'account-sync.json'), 'utf-8')
        .includes(syncKey),
      true
    )
  })

  it('unregisters: forgets the key and can register again', async () => {
    const node = await createNode()
    await node.sync.register(ADDRESS, syncKey)
    await node.sync.append(ADDRESS, { kind: 'channel', id: 'room', data: {} })
    assert.deepEqual(await node.sync.unregister(ADDRESS), { registered: false })
    assert.deepEqual(node.sync.status(ADDRESS), { registered: false })
    assert.equal(
      fs
        .readFileSync(path.join(node.root, 'account-sync.json'), 'utf-8')
        .includes(syncKey),
      false
    )
    assert.deepEqual(await node.sync.unregister(ADDRESS), { registered: false })
    assert.equal((await node.sync.register(ADDRESS, syncKey)).registered, true)
  })

  it('emits change events with the winning entries', async () => {
    const node = await createNode()
    await node.sync.register(ADDRESS, syncKey)
    const events = []
    node.sync.on('change', event => events.push(event))
    await node.sync.append(ADDRESS, { kind: 'channel', id: 'room', data: {} })
    assert.equal(events.length, 1)
    assert.equal(events[0].address, ADDRESS)
    assert.equal(events[0].changed[0].id, 'room')
  })

  it('keeps merging after a change listener throws', async () => {
    const node = await createNode()
    await node.sync.register(ADDRESS, syncKey)
    const events = []
    let thrown = false
    node.sync.on('change', event => {
      events.push(event)
      if (!thrown) {
        thrown = true
        throw new Error('listener broke')
      }
    })
    await node.sync.append(ADDRESS, { kind: 'channel', id: 'one', data: {} })
    await node.sync.append(ADDRESS, { kind: 'channel', id: 'two', data: {} })
    assert.equal(thrown, true)
    assert.deepEqual(
      events.map(event => event.changed[0].id),
      ['one', 'two']
    )
    assert.deepEqual(
      node.sync
        .list(ADDRESS)
        .map(entry => entry.id)
        .sort(),
      ['one', 'two']
    )
  })
})

describe('AccountSync (direct dialing)', () => {
  function fakeSwarm(publicKeyHex) {
    return {
      keyPair: { publicKey: Buffer.from(publicKeyHex, 'hex') },
      joined: [],
      peers: [],
      left: [],
      join(topic) {
        this.joined.push(topic)
        return {}
      },
      leave() {
        return Promise.resolve()
      },
      joinPeer(key) {
        this.peers.push(Buffer.from(key).toString('hex'))
      },
      leavePeer(key) {
        this.left.push(Buffer.from(key).toString('hex'))
      },
    }
  }

  async function createDialNode(publicKeyHex) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'most-account-dial-'))
    const store = new Corestore(root, {
      primaryKey: Buffer.alloc(32).fill('most-box-global-shared-seed-v1'),
      unsafe: true,
    })
    await store.ready()
    const swarm = fakeSwarm(publicKeyHex)
    const sync = new AccountSync({
      store,
      dataPath: root,
      swarm,
      chatSwarm: null,
    })
    cleanups.push(async () => fs.rmSync(root, { recursive: true, force: true }))
    cleanups.push(async () => {
      await sync.stop()
      await store.close()
    })
    return { sync, swarm }
  }

  it('dials the file-swarm key from a same-account hello, once, and never itself', async () => {
    const a = await createDialNode('aa'.repeat(32))
    const b = await createDialNode('bb'.repeat(32))
    await a.sync.register(ADDRESS, syncKey)
    await b.sync.register(ADDRESS, syncKey)
    const sent = []
    const streamOf = target => {
      const stream = new EventEmitter()
      stream.write = line => {
        sent.push(JSON.parse(line))
        void target.sync.handleMessage(null, JSON.parse(line))
        return true
      }
      return stream
    }
    a.sync.attachStream(streamOf(b))
    b.sync.attachStream(streamOf(a))
    await waitFor(() => a.swarm.peers.length > 0 && b.swarm.peers.length > 0)

    assert.deepEqual(a.swarm.peers, ['bb'.repeat(32)])
    assert.deepEqual(b.swarm.peers, ['aa'.repeat(32)])

    // 重复的 hello（例如学到新设备后重新通告）不会重复拨号
    a.sync.attachStream(streamOf(b))
    await new Promise(resolve => setTimeout(resolve, 100))
    assert.deepEqual(b.swarm.peers, ['aa'.repeat(32)])
    assert.ok(
      sent.every(message => !JSON.stringify(message).includes('aa'.repeat(32)))
    )
  })

  it('ignores the dial request from a device with a different sync key', async () => {
    const a = await createDialNode('aa'.repeat(32))
    const stranger = await createDialNode('cc'.repeat(32))
    await a.sync.register(ADDRESS, syncKey)
    await stranger.sync.register(
      ADDRESS,
      chatAccountFromSeed(OTHER_SEED).syncKey
    )
    const stream = new EventEmitter()
    stream.write = line => {
      void a.sync.handleMessage(null, JSON.parse(line))
      return true
    }
    stranger.sync.attachStream(stream)
    await new Promise(resolve => setTimeout(resolve, 200))
    assert.deepEqual(a.swarm.peers, [])
  })

  it('stops dialing peers when the account is unregistered', async () => {
    const a = await createDialNode('aa'.repeat(32))
    const b = await createDialNode('bb'.repeat(32))
    await a.sync.register(ADDRESS, syncKey)
    await b.sync.register(ADDRESS, syncKey)
    const stream = new EventEmitter()
    stream.write = line => {
      void a.sync.handleMessage(null, JSON.parse(line))
      return true
    }
    b.sync.attachStream(stream)
    await waitFor(() => a.swarm.peers.length > 0)
    await a.sync.unregister(ADDRESS)
    assert.deepEqual(a.swarm.left, ['bb'.repeat(32)])
  })
})

describe('AccountSync (several devices)', () => {
  it('discovers each other through hello and converges in both directions', async () => {
    const a = await createNode()
    const b = await createNode()
    await a.sync.register(ADDRESS, syncKey)
    await b.sync.register(ADDRESS, syncKey)
    await a.sync.append(ADDRESS, {
      kind: 'channel',
      id: 'from-a',
      data: { by: 'a' },
    })
    connect(a, b)

    await waitFor(() =>
      b.sync.list(ADDRESS).some(entry => entry.id === 'from-a')
    )
    await b.sync.append(ADDRESS, {
      kind: 'channel',
      id: 'from-b',
      data: { by: 'b' },
    })
    await waitFor(() =>
      a.sync.list(ADDRESS).some(entry => entry.id === 'from-b')
    )

    await b.sync.append(ADDRESS, {
      kind: 'channel',
      id: 'from-a',
      deleted: true,
    })
    await waitFor(
      () => !a.sync.list(ADDRESS).some(entry => entry.id === 'from-a')
    )
    const ids = list => list.map(entry => entry.id).sort()
    assert.deepEqual(ids(a.sync.list(ADDRESS)), ids(b.sync.list(ADDRESS)))
    assert.notEqual(
      a.sync.status(ADDRESS).deviceId,
      b.sync.status(ADDRESS).deviceId
    )
  })

  it('never opens or applies cores from a device with a different sync key', async () => {
    const a = await createNode()
    const stranger = await createNode()
    await a.sync.register(ADDRESS, syncKey)
    await stranger.sync.register(
      ADDRESS,
      chatAccountFromSeed(OTHER_SEED).syncKey
    )
    await stranger.sync.append(ADDRESS, {
      kind: 'channel',
      id: 'evil',
      data: {},
    })
    connect(a, stranger)
    await new Promise(resolve => setTimeout(resolve, 500))
    assert.equal(a.sync.status(ADDRESS).writerCores, 1)
    assert.deepEqual(a.sync.list(ADDRESS), [])
  })

  it('syncs three devices through a chain', async () => {
    const a = await createNode()
    const b = await createNode()
    const c = await createNode()
    for (const node of [a, b, c]) await node.sync.register(ADDRESS, syncKey)
    connect(a, b)
    connect(b, c)
    await a.sync.append(ADDRESS, { kind: 'channel', id: 'x', data: {} })
    await waitFor(() => c.sync.list(ADDRESS).some(entry => entry.id === 'x'))
    assert.equal(c.sync.status(ADDRESS).writerCores >= 2, true)
  })
})

describe('AccountSync chat topic re-lookup', () => {
  // docs/protocol/v2/discovery.md §4: a missed first lookup must not leave
  // two devices of one account apart for Hyperswarm's ten-minute re-query.
  async function createLookupNode(context) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'most-account-look-'))
    const store = new Corestore(root, {
      primaryKey: Buffer.alloc(32).fill('most-box-global-shared-seed-v1'),
      unsafe: true,
    })
    await store.ready()
    const discovery = {
      refreshes: 0,
      refresh: async () => discovery.refreshes++,
    }
    const sync = new AccountSync({
      store,
      dataPath: root,
      swarm: { join() {}, keyPair: { publicKey: Buffer.alloc(32, 1) } },
      chatSwarm: { join: () => discovery },
    })
    cleanups.push(async () => fs.rmSync(root, { recursive: true, force: true }))
    cleanups.push(async () => {
      context.mock.timers.reset()
      await sync.stop()
      await store.close()
    })
    return { sync, discovery }
  }

  const flush = () => new Promise(resolve => setImmediate(resolve))

  it('looks the chat topic up again at 5, 15, 30 and 60 s while no device answers', async t => {
    const node = await createLookupNode(t)
    t.mock.timers.enable({ apis: ['setTimeout'] })
    await node.sync.register(ADDRESS, syncKey)
    const lookups = []
    for (const at of [5000, 15000, 30000, 60000, 120000]) {
      t.mock.timers.tick(at - (lookups.at(-1)?.at || 0))
      await flush()
      lookups.push({ at, refreshes: node.discovery.refreshes })
    }
    // Each re-lookup waits for the query in flight and refreshes again.
    assert.deepEqual(
      lookups.map(item => item.refreshes),
      [2, 4, 6, 8, 8]
    )
  })

  it('stops once a hello from another device of the account arrives', async t => {
    const node = await createLookupNode(t)
    const other = await createLookupNode(t)
    t.mock.timers.enable({ apis: ['setTimeout'] })
    await node.sync.register(ADDRESS, syncKey)
    await other.sync.register(ADDRESS, syncKey)
    t.mock.timers.tick(5000)
    await flush()
    assert.equal(node.discovery.refreshes, 2)
    const stream = new EventEmitter()
    stream.write = line => {
      void node.sync.handleMessage(null, JSON.parse(line))
      return true
    }
    other.sync.attachStream(stream)
    await flush()
    t.mock.timers.tick(55000)
    await flush()
    assert.equal(node.discovery.refreshes, 2)
  })
})

describe('AccountSync device count', () => {
  it('counts devices heard in the last 30 days and drops a lost one', async () => {
    let now = 1_000_000
    const nodes = []
    for (let i = 0; i < 2; i++) {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), 'most-account-dev-'))
      const store = new Corestore(root, {
        primaryKey: Buffer.alloc(32).fill('most-box-global-shared-seed-v1'),
        unsafe: true,
      })
      await store.ready()
      const sync = new AccountSync({
        store,
        dataPath: root,
        swarm: { join() {}, keyPair: { publicKey: Buffer.alloc(32, i + 1) } },
        chatSwarm: { join() {} },
        now: () => now,
      })
      cleanups.push(async () => {
        await sync.stop()
        await store.close()
        fs.rmSync(root, { recursive: true, force: true })
      })
      await sync.register(ADDRESS, syncKey)
      nodes.push(sync)
    }
    assert.equal(nodes[0].status(ADDRESS).devices, 1)
    const stream = new EventEmitter()
    stream.write = line => {
      void nodes[0].handleMessage(null, JSON.parse(String(line)))
      return true
    }
    nodes[1].attachStream(stream)
    await waitFor(() => nodes[0].status(ADDRESS).devices === 2)
    now += 30 * 24 * 60 * 60 * 1000
    assert.equal(nodes[0].status(ADDRESS).devices, 1)
  })
})
