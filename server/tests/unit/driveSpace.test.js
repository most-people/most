import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { freeDriveEntry, storedBytesExcept } from '../../src/core/driveSpace.js'

const FORCE = 1
const DISABLE = 2

function createDrive(store, byteLength, calls) {
  const storage = {
    store,
    core: {},
    db: { compactRange: async (start, end, options) => calls.push(options) },
    compact() {
      return this.db.compactRange(null, null)
    },
  }
  return {
    entry: async () => ({ value: { blob: { byteLength } } }),
    clear: async () => {},
    blobs: { core: { core: { storage } } },
  }
}

describe('freeDriveEntry', () => {
  it('rewrites live data only once enough was freed, and no more than that', async () => {
    const store = {}
    const calls = []
    const free = () => freeDriveEntry(createDrive(store, 10, calls), '/a', 100)
    for (let index = 0; index < 4; index++) assert.equal(await free(), null)
    assert.deepEqual(
      calls.map(call => call.blobGarbageCollectionPolicy),
      [DISABLE, DISABLE, FORCE, DISABLE]
    )
    assert.equal(calls[2].blobGarbageCollectionAgeCutoff, 0.3)
  })

  it('rewrites at most 1 GiB of a large store', async () => {
    const GiB = 1024 ** 3
    const calls = []
    await freeDriveEntry(createDrive({}, 5 * GiB, calls), '/a', 1000 * GiB)
    assert.equal(calls[0].blobGarbageCollectionPolicy, FORCE)
    assert.equal(calls[0].blobGarbageCollectionAgeCutoff, 0.001)
  })

  it('frees everything when nothing else is stored', async () => {
    const calls = []
    await freeDriveEntry(createDrive({}, 10, calls), '/a', 0)
    assert.equal(calls[0].blobGarbageCollectionPolicy, FORCE)
    assert.equal(calls[0].blobGarbageCollectionAgeCutoff, 1)
  })

  it('returns a failure instead of throwing and ignores missing content', async () => {
    const calls = []
    const broken = createDrive({}, 10, calls)
    broken.clear = async () => {
      throw new Error('disk error')
    }
    assert.match((await freeDriveEntry(broken, '/a', 0)).message, /disk error/)
    const missing = { entry: async () => null }
    assert.equal(await freeDriveEntry(missing, '/a', 0), null)
    assert.equal(calls.length, 0)
  })
})

it('counts the files a node keeps without the given one', () => {
  const holdings = [
    { cid: 'a', size: 5 },
    { cid: 'b', size: 7 },
    { cid: 'c', size: 100, kind: 'collection' },
    { cid: 'd' },
  ]
  assert.equal(storedBytesExcept(holdings, 'a'), 7)
})
