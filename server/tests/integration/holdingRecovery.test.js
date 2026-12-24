// Holding records and their recovery (F1/F3): what a node may claim to hold
// after a restart. Found missing by mutation testing
// (scripts/mutation/stryker.engine.json). Network is off: only the node's
// own drive and its metadata files are involved.
import { describe, it, afterEach } from 'node:test'
import assert from 'node:assert'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Writable } from 'node:stream'
import b4a from 'b4a'
import Corestore from 'corestore'
import Hyperdrive from 'hyperdrive'
import { MostBoxEngine } from '../../src/index.js'
import { calculateCid } from '../../src/core/cid.js'
import { getCidInfo } from '../../src/core/cidTopic.js'
import { cidDriveName } from '../../src/core/cidDriveExchange.js'
import { loadOrCreateNodeSeed } from '../../src/node/nodeIdentity.js'
import {
  GLOBAL_SHARED_SEED_STRING,
  HOLDING_REJOIN_BATCH_DELAY,
  HOLDING_REJOIN_BATCH_SIZE,
} from '../../src/config.js'

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const cleanups = []

afterEach(async () => {
  while (cleanups.length > 0) await cleanups.pop()()
})

function tempDataPath() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'most-holding-recovery-'))
  cleanups.push(async () => fs.rmSync(dir, { recursive: true, force: true }))
  return path.join(dir, 'data')
}

async function startEngine(dataPath, onEvent, setup) {
  const engine = new MostBoxEngine({
    dataPath,
    disableNetwork: true,
    downloadTimeout: 100,
  })
  if (onEvent) engine.on('holding:resume', onEvent)
  if (setup) setup(engine)
  cleanups.push(() => engine.stop().catch(() => {}))
  await engine.start()
  return engine
}

// A data directory whose node has run once, so the node seed exists.
async function initDataPath() {
  const dataPath = tempDataPath()
  const engine = new MostBoxEngine({ dataPath, disableNetwork: true })
  await engine.start()
  await engine.stop()
  return dataPath
}

// Put bytes at /<cid> of the node's own CID drive, outside the engine.
// With clearBlocks the entry stays but its blocks are dropped, as after an
// interrupted write or a store that lost data.
async function putInOwnDrive(dataPath, cid, bytes, { clearBlocks } = {}) {
  const store = new Corestore(dataPath, {
    primaryKey: b4a.alloc(32).fill(GLOBAL_SHARED_SEED_STRING),
    unsafe: true,
  })
  const { topic } = getCidInfo(cid)
  const drive = new Hyperdrive(
    store.namespace(cidDriveName(loadOrCreateNodeSeed(dataPath), topic))
  )
  await drive.ready()
  await drive.put('/' + cid, bytes)
  if (clearBlocks) await drive.clear('/' + cid)
  await drive.close()
  await store.close()
}

function writeHoldings(dataPath, records) {
  fs.writeFileSync(
    path.join(dataPath, 'node-holdings.json'),
    JSON.stringify(records, null, 2)
  )
}

async function cidOf(text) {
  return (await calculateCid(Buffer.from(text))).cid.toString()
}

async function waitFor(check, timeout = 5000) {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    const value = check()
    if (value) return value
    await sleep(20)
  }
  throw new Error('condition not met in time')
}

// Make Hyperdrive#entry misbehave for one key: `slow` answers after 1 s,
// `closedOnce` throws a closed-session error on the first drive instance
// that asks (as when its session was closed underneath) and works on any
// instance opened after it; `failOnce` does the same with another error.
function patchEntry(key, mode) {
  const original = Hyperdrive.prototype.entry
  const dead = new WeakSet()
  let marked = false
  Hyperdrive.prototype.entry = function (name, ...rest) {
    if (name === key) {
      if (mode === 'slow') {
        return sleep(1000).then(() => original.call(this, name, ...rest))
      }
      if (mode === 'closedOnce' || mode === 'failOnce') {
        if (!marked) {
          dead.add(this)
          marked = true
        }
        if (dead.has(this)) {
          return Promise.reject(
            mode === 'failOnce'
              ? new Error('disk read failed')
              : Object.assign(new Error('closed session'), {
                  code: 'SESSION_CLOSED',
                })
          )
        }
      }
    }
    return original.call(this, name, ...rest)
  }
  cleanups.push(async () => {
    Hyperdrive.prototype.entry = original
  })
}

describe('holding records', () => {
  it('rejects records without a CID or with a bad size', async () => {
    const engine = await startEngine(await initDataPath())
    const cid = await cidOf('valid')

    await assert.rejects(
      engine.addHolding({ fileName: 'x', size: 1 }),
      /^ValidationError: cid is required$|cid is required/
    )
    for (const size of [-1, 'abc', Infinity]) {
      await assert.rejects(
        engine.addHolding({ cid, fileName: 'x', size }),
        /size must be a non-negative number/,
        String(size)
      )
    }
    assert.deepStrictEqual(engine.listHoldings(), [])
  })

  it('keeps the collection kind and drops other kinds', async () => {
    const engine = await startEngine(await initDataPath())
    const collection = await engine.addHolding({
      cid: await cidOf('collection'),
      size: 1,
      kind: 'collection',
    })
    const other = await engine.addHolding({
      cid: await cidOf('other'),
      size: 1,
      kind: 'folder',
    })
    assert.strictEqual(collection.kind, 'collection')
    assert.strictEqual(Object.hasOwn(other, 'kind'), false)
    assert.strictEqual(collection.fileName, collection.cid)
    assert.strictEqual(collection.source, 'manual')
  })

  it('refuses to start on a holdings file that is not a list', async () => {
    const dataPath = await initDataPath()
    fs.writeFileSync(path.join(dataPath, 'node-holdings.json'), '{}')
    await assert.rejects(startEngine(dataPath), err => {
      assert.match(err.message, /node holdings/)
      assert.match(err.details.primaryError, /must be an array/)
      return true
    })
  })

  it('refuses to start on a holding record with a bad size', async () => {
    const dataPath = await initDataPath()
    writeHoldings(dataPath, [{ cid: await cidOf('bad size'), size: -5 }])
    await assert.rejects(startEngine(dataPath), /node holdings/)
  })
})

describe('holding recovery after restart', () => {
  it('resumes only holdings whose bytes the node can read by CID', async () => {
    const dataPath = await initDataPath()
    const bytes = Buffer.from('held only in the own drive')
    const present = (await calculateCid(bytes)).cid.toString()
    const missing = await cidOf('never written')
    await putInOwnDrive(dataPath, present, bytes)
    writeHoldings(dataPath, [
      { cid: present, fileName: 'kept.txt', size: bytes.length },
      { cid: missing, fileName: 'gone.txt', size: 9 },
    ])

    const events = []
    const engine = await startEngine(dataPath, event => events.push(event))
    const byCid = cid => engine.listHoldings().find(item => item.cid === cid)
    await waitFor(
      () =>
        byCid(present)?.seedStatus === 'active' &&
        byCid(missing)?.seedStatus === 'error'
    )

    assert.strictEqual(byCid(present).joined, true)
    assert.strictEqual(byCid(missing).joined, false)
    assert.strictEqual(byCid(missing).seedError, 'Local CID content missing')
    const forCid = cid =>
      events.filter(e => e.cid === cid).map(e => [e.status, e.code])
    assert.deepStrictEqual(forCid(present), [
      ['checking', undefined],
      ['active', undefined],
    ])
    assert.deepStrictEqual(forCid(missing), [
      ['checking', undefined],
      ['error', 'LOCAL_CONTENT_MISSING'],
    ])
    const error = events.find(e => e.cid === missing && e.status === 'error')
    assert.strictEqual(error.error, 'Local CID content missing')
    assert.strictEqual(error.topic, getCidInfo(missing).topicHex)
  })

  it('does not resume a holding whose entry is kept but blocks are gone', async () => {
    const dataPath = await initDataPath()
    const bytes = Buffer.from('entry without blocks')
    const cid = (await calculateCid(bytes)).cid.toString()
    await putInOwnDrive(dataPath, cid, bytes, { clearBlocks: true })
    writeHoldings(dataPath, [{ cid, fileName: 'cleared.txt', size: 20 }])

    const events = []
    const engine = await startEngine(dataPath, event => events.push(event))
    await waitFor(() => engine.listHoldings()[0]?.seedStatus === 'error')
    assert.deepStrictEqual(
      events.map(e => [e.status, e.code]),
      [
        ['checking', undefined],
        ['error', 'LOCAL_CONTENT_MISSING'],
      ]
    )
    assert.strictEqual(
      await engine.getLocalCidAvailability(`most://${cid}`),
      null
    )
  })

  it('reports a failed topic join as an error with the error code', async () => {
    const dataPath = await initDataPath()
    const plain = Buffer.from('join fails without a code')
    const coded = Buffer.from('join fails with a code')
    const plainCid = (await calculateCid(plain)).cid.toString()
    const codedCid = (await calculateCid(coded)).cid.toString()
    await putInOwnDrive(dataPath, plainCid, plain)
    await putInOwnDrive(dataPath, codedCid, coded)
    writeHoldings(dataPath, [
      { cid: plainCid, size: plain.length },
      { cid: codedCid, size: coded.length },
    ])

    const events = []
    const engine = await startEngine(
      dataPath,
      event => events.push(event),
      // A listener that throws makes the join itself throw.
      eng =>
        eng.on('file:topic:joined', ({ cid }) => {
          if (cid === plainCid) throw new Error('join broke')
          throw Object.assign(new Error('join refused'), { code: 'REFUSED' })
        })
    )
    await waitFor(() =>
      engine.listHoldings().every(item => item.seedStatus === 'error')
    )
    const last = cid => events.filter(e => e.cid === cid).at(-1)
    assert.deepStrictEqual(
      [last(plainCid).status, last(plainCid).code, last(plainCid).error],
      ['error', 'UNKNOWN', 'join broke']
    )
    assert.deepStrictEqual(
      [last(codedCid).status, last(codedCid).code, last(codedCid).error],
      ['error', 'REFUSED', 'join refused']
    )
    const plainHolding = engine
      .listHoldings()
      .find(item => item.cid === plainCid)
    assert.strictEqual(plainHolding.seedError, 'join broke')
    assert.strictEqual(plainHolding.topic, getCidInfo(plainCid).topicHex)
  })

  it('checks every holding when there are more than one batch', async () => {
    const dataPath = await initDataPath()
    const count = HOLDING_REJOIN_BATCH_SIZE * 2 + 1
    const cids = []
    for (let i = 0; i < count; i += 1) cids.push(await cidOf(`missing ${i}`))
    writeHoldings(
      dataPath,
      cids.map(cid => ({ cid, size: 1 }))
    )

    const checked = new Map()
    const times = []
    const engine = await startEngine(dataPath, event => {
      times.push({ ...event, at: performance.now() })
      if (event.status !== 'checking') return
      checked.set(event.cid, (checked.get(event.cid) || 0) + 1)
    })
    await waitFor(() =>
      engine.listHoldings().every(item => item.seedStatus === 'error')
    )
    // Let a run that would go over the holdings again show itself.
    await sleep(300)
    assert.strictEqual(checked.size, count)
    assert.ok([...checked.values()].every(n => n === 1))

    // Batches are paced: the next one starts after the delay, not at once.
    const firstBatch = new Set(cids.slice(0, HOLDING_REJOIN_BATCH_SIZE))
    const firstDone = Math.max(
      ...times.filter(e => firstBatch.has(e.cid)).map(e => e.at)
    )
    const secondStart = times.find(
      e => e.cid === cids[HOLDING_REJOIN_BATCH_SIZE] && e.status === 'checking'
    ).at
    assert.ok(
      secondStart - firstDone >= HOLDING_REJOIN_BATCH_DELAY - 10,
      `second batch started ${secondStart - firstDone} ms after the first`
    )
  })

  it('skips a holding removed while recovery is running', async () => {
    const dataPath = await initDataPath()
    // The third batch has two holdings: one stays, one is removed.
    const count = HOLDING_REJOIN_BATCH_SIZE * 2 + 2
    const cids = []
    for (let i = 0; i < count; i += 1) cids.push(await cidOf(`removed ${i}`))
    writeHoldings(
      dataPath,
      cids.map(cid => ({ cid, size: 1 }))
    )
    const removed = cids.at(-1)
    // Hold the second batch long enough for the removal to finish first.
    patchEntry('/' + cids[HOLDING_REJOIN_BATCH_SIZE], 'slow')

    const checked = []
    const done = new Set()
    let removal = null
    await startEngine(
      dataPath,
      event => {
        if (event.status === 'checking') checked.push(event.cid)
        else done.add(event.cid)
      },
      eng =>
        eng.on('holding:resume', event => {
          if (event.cid === cids[0] && event.status === 'checking') {
            removal = eng.deletePublishedFile(removed)
          }
        })
    )
    await waitFor(() => done.has(cids.at(-2)), 10000)
    await removal
    await sleep(100)
    assert.strictEqual(checked.includes(removed), false)
    assert.strictEqual(checked.length, count - 1)
  })

  it('answers availability and downloads from a holding without a library record', async () => {
    const dataPath = await initDataPath()
    const bytes = Buffer.from('holding fallback content')
    const cid = (await calculateCid(bytes)).cid.toString()
    await putInOwnDrive(dataPath, cid, bytes)
    writeHoldings(dataPath, [
      { cid, fileName: 'from-holding.txt', size: bytes.length },
    ])

    const engine = await startEngine(dataPath)
    await waitFor(
      () =>
        engine.listHoldings().find(item => item.cid === cid)?.seedStatus ===
        'active'
    )

    const availability = await engine.getLocalCidAvailability(
      `most://${cid}?filename=link.txt`
    )
    assert.deepStrictEqual(availability, {
      available: true,
      cid,
      fileName: 'link.txt',
      size: bytes.length,
      localAvailable: true,
      alreadyExists: false,
    })

    const result = await engine.downloadFile(`most://${cid}?filename=link.txt`)
    assert.strictEqual(result.localAvailable, true)
    assert.strictEqual(result.alreadyExists, false)
    const holding = engine.listHoldings().find(item => item.cid === cid)
    assert.strictEqual(holding.fileName, 'from-holding.txt')
    assert.strictEqual(holding.size, bytes.length)
  })

  it('reports a holding whose drive has no bytes as not available', async () => {
    const dataPath = await initDataPath()
    const cid = await cidOf('recorded but not written')
    writeHoldings(dataPath, [{ cid, fileName: 'empty.txt', size: 3 }])

    const engine = await startEngine(dataPath)
    await waitFor(
      () =>
        engine.listHoldings().find(item => item.cid === cid)?.seedStatus ===
        'error'
    )
    assert.strictEqual(
      await engine.getLocalCidAvailability(`most://${cid}`),
      null
    )
  })

  it('takes the size from the stored bytes, not from the holding', async () => {
    const dataPath = await initDataPath()
    const bytes = Buffer.from('twenty-one bytes long')
    const empty = Buffer.alloc(0)
    const cid = (await calculateCid(bytes)).cid.toString()
    const emptyCid = (await calculateCid(empty)).cid.toString()
    await putInOwnDrive(dataPath, cid, bytes)
    await putInOwnDrive(dataPath, emptyCid, empty)
    writeHoldings(dataPath, [
      { cid, size: 999 },
      { cid: emptyCid, size: 0 },
    ])

    const engine = await startEngine(dataPath)
    await waitFor(() =>
      engine.listHoldings().every(item => item.seedStatus === 'active')
    )
    const sizeOf = async c =>
      (await engine.getLocalCidAvailability(`most://${c}`))?.size
    assert.strictEqual(await sizeOf(cid), bytes.length)
    assert.strictEqual(await sizeOf(emptyCid), 0)
  })

  it('does not use bytes in the own drive without a holding or record', async () => {
    const dataPath = await initDataPath()
    const bytes = Buffer.from('unverified bytes')
    const cid = (await calculateCid(bytes)).cid.toString()
    await putInOwnDrive(dataPath, cid, bytes)

    const engine = await startEngine(dataPath)
    assert.strictEqual(
      await engine.getLocalCidAvailability(`most://${cid}`),
      null
    )
  })
})

describe('storing a verified download', () => {
  it('records nothing when the bytes cannot be written to the own drive', async () => {
    const seed = await startEngine(tempDataPath())
    const downloader = await startEngine(tempDataPath())
    const content = Buffer.from('verified but not stored')
    const { cid } = await seed.publishFile(content, 'stored.txt')
    const link = seed.replicateWith(downloader)
    cleanups.push(async () => link.close())

    // Drop the writes of /<cid> into any drive: the CID check passes, the
    // copy that would be seeded never lands.
    const originalWrite = Hyperdrive.prototype.createWriteStream
    Hyperdrive.prototype.createWriteStream = function (name, ...rest) {
      if (name === '/' + cid) {
        return new Writable({ write: (_chunk, _enc, done) => done() })
      }
      return originalWrite.call(this, name, ...rest)
    }
    cleanups.push(async () => {
      Hyperdrive.prototype.createWriteStream = originalWrite
    })

    await assert.rejects(
      downloader.downloadFile(`most://${cid}?filename=stored.txt`, null, {
        timeout: 5000,
      }),
      /Failed to write file to Hyperdrive for seeding: \/b/
    )
    assert.deepStrictEqual(downloader.listHoldings(), [])
    assert.deepStrictEqual(downloader.listPublishedFiles(), [])
  })

  it('records nothing when the written entry has no readable blocks', async () => {
    const seed = await startEngine(tempDataPath())
    const downloader = await startEngine(tempDataPath())
    const content = Buffer.from('entry written, blocks not there')
    const { cid } = await seed.publishFile(content, 'blockless.txt')
    const link = seed.replicateWith(downloader)
    cleanups.push(async () => link.close())

    // Once the downloader has written /<cid>, every drive denies having its
    // blocks, as if the store lost them right after the write.
    const originalWrite = Hyperdrive.prototype.createWriteStream
    const originalHas = Hyperdrive.prototype.has
    let written = false
    Hyperdrive.prototype.createWriteStream = function (name, ...rest) {
      if (name === '/' + cid) written = true
      return originalWrite.call(this, name, ...rest)
    }
    Hyperdrive.prototype.has = function (name, ...rest) {
      if (written && name === '/' + cid) return Promise.resolve(false)
      return originalHas.call(this, name, ...rest)
    }
    cleanups.push(async () => {
      Hyperdrive.prototype.createWriteStream = originalWrite
      Hyperdrive.prototype.has = originalHas
    })

    await assert.rejects(
      downloader.downloadFile(`most://${cid}?filename=blockless.txt`, null, {
        timeout: 5000,
      }),
      /Failed to write file to Hyperdrive for seeding: \/b/
    )
    assert.deepStrictEqual(downloader.listHoldings(), [])
  })
})

describe('local content lookup', () => {
  const OWNER_A = '0x' + 'a'.repeat(40)
  const OWNER_B = '0x' + 'b'.repeat(40)

  it('finds a file record only in its owner library unless asked for public', async () => {
    const engine = await startEngine(tempDataPath())
    await engine.publishFile(Buffer.from('first of a'), 'first.txt', {
      ownerAddress: OWNER_A,
    })
    const { cid } = await engine.publishFile(
      Buffer.from('second of a'),
      'second.txt',
      { ownerAddress: OWNER_A }
    )

    const own = await engine.readFileRaw(cid, { ownerAddress: OWNER_A })
    assert.strictEqual(own.fileName, 'second.txt')
    assert.strictEqual(own.buffer.toString(), 'second of a')
    await assert.rejects(
      engine.readFileRaw(cid, { ownerAddress: OWNER_B }),
      /File not found/
    )
    const shared = await engine.readFileRaw(cid, {
      ownerAddress: OWNER_B,
      public: true,
    })
    assert.strictEqual(shared.fileName, 'second.txt')
  })

  it('reports content as unavailable when the local probe is too slow', async () => {
    const dataPath = tempDataPath()
    const engine = new MostBoxEngine({
      dataPath,
      disableNetwork: true,
      localContentProbeTimeout: 100,
    })
    cleanups.push(() => engine.stop().catch(() => {}))
    await engine.start()
    const { cid } = await engine.publishFile(
      Buffer.from('probe me'),
      'probe.txt'
    )
    patchEntry('/' + cid, 'slow')

    const started = Date.now()
    const files = await engine.listPublishedFilesWithAvailability()
    assert.strictEqual(files.find(f => f.cid === cid).localAvailable, false)
    assert.ok(Date.now() - started < 5000)
  })

  it('reopens the drive once when its session was closed', async () => {
    const engine = await startEngine(tempDataPath())
    const { cid } = await engine.publishFile(
      Buffer.from('closed then reopened'),
      'reopen.txt'
    )
    patchEntry('/' + cid, 'closedOnce')

    const result = await engine.readFileRaw(cid)
    assert.strictEqual(result.buffer.toString(), 'closed then reopened')
  })

  it('does not reopen the drive for other read errors', async () => {
    const engine = await startEngine(tempDataPath())
    const { cid } = await engine.publishFile(
      Buffer.from('read fails once'),
      'fail.txt'
    )
    patchEntry('/' + cid, 'failOnce')

    await assert.rejects(engine.readFileRaw(cid))
  })

  it('names a held collection after its holding when no record has it', async () => {
    const engine = await startEngine(tempDataPath())
    const { cid } = await engine.publishCollection(
      [
        { path: 'Album/a.txt', content: Buffer.from('first') },
        { path: 'Album/b.txt', content: Buffer.from('second') },
      ],
      'Held album',
      { addToLibrary: false }
    )
    assert.deepStrictEqual(engine.listPublishedFiles(), [])
    assert.strictEqual(
      engine.listHoldings().find(item => item.cid === cid).fileName,
      'Held album'
    )

    const collection = await engine.getCollection(cid)
    assert.strictEqual(collection.fileName, 'Held album')
    assert.strictEqual(collection.fileCount, 2)
  })
})

describe('local availability in the file list', () => {
  it('is true for a seeded file and false once its topic join failed', async () => {
    const dataPath = tempDataPath()
    const first = await startEngine(dataPath)
    const { cid } = await first.publishFile(Buffer.from('listed'), 'list.txt')
    const listed = () =>
      first.listPublishedFiles().find(file => file.cid === cid)
    assert.strictEqual(listed().localAvailable, true)
    await first.stop()

    const engine = await startEngine(dataPath, null, eng =>
      eng.on('file:topic:joined', () => {
        throw new Error('join broke')
      })
    )
    const file = () =>
      engine.listPublishedFiles().find(item => item.cid === cid)
    await waitFor(() => file()?.seedStatus === 'error')
    // The topic was joined before the failure; the error still wins.
    assert.strictEqual(file().localAvailable, false)
  })

  it('is false for a collection file whose topic was joined without a holding', async () => {
    const engine = await startEngine(tempDataPath())
    const { cid } = await engine.publishCollection(
      [
        { path: 'Share/a.txt', content: Buffer.from('child a') },
        { path: 'Share/b.txt', content: Buffer.from('child b') },
      ],
      'Share',
      { seedChildFiles: false }
    )
    const child = (await engine.getCollection(cid)).files[0]
    assert.ok(!engine.listHoldings().some(item => item.cid === child.cid))

    await engine.joinCidTopic(child.cid)
    const after = (await engine.getCollection(cid)).files.find(
      file => file.cid === child.cid
    )
    assert.strictEqual(after.seedStatus, 'active')
    assert.strictEqual(after.localAvailable, false)
  })
})

describe('storing a verified download over a damaged copy', () => {
  it('rewrites the bytes when the own drive has the entry but not its blocks', async () => {
    const seed = await startEngine(tempDataPath())
    const content = Buffer.from('bytes lost under a kept entry')
    const { cid } = await seed.publishFile(content, 'lost.txt')

    const dataPath = await initDataPath()
    await putInOwnDrive(dataPath, cid, content, { clearBlocks: true })
    const downloader = await startEngine(dataPath)
    const link = seed.replicateWith(downloader)
    cleanups.push(async () => link.close())

    await downloader.downloadFile(`most://${cid}?filename=lost.txt`, null, {
      timeout: 5000,
    })
    const stored = await downloader.readFileRaw(cid, { public: true })
    assert.ok(stored.buffer.equals(content))
    assert.strictEqual(downloader.listHoldings()[0].cid, cid)
  })
})
