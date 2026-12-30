import { describe, it, before, after } from 'node:test'
import assert from 'node:assert'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { PassThrough, Readable, Writable } from 'node:stream'
import b4a from 'b4a'
import Corestore from 'corestore'
import Hyperdrive from 'hyperdrive'
import Hypercore from 'hypercore'
import HypercoreError from 'hypercore-errors'
import { CID } from 'multiformats/cid'
import { MostBoxEngine } from '../../src/index.js'
import { calculateCid, calculateDirectoryCid } from '../../src/core/cid.js'
import { getCidInfo } from '../../src/core/cidTopic.js'
import { GLOBAL_SHARED_SEED_STRING } from '../../src/config.js'
import { cidDriveName } from '../../src/core/cidDriveExchange.js'
import { loadOrCreateNodeSeed } from '../../src/node/nodeIdentity.js'
import { resolveChannelHandle } from '../../src/core/channelKeysV2.js'
import { Wallet } from 'ethers'
import {
  addressOf,
  sendTestMessage,
  signedMessage,
  updateTestProfile,
  presenceOptions,
  signedVoice,
  defaultSigner,
} from '../helpers/signedMessage.js'

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

// Compare file bytes without assert's element diff: on a mismatch of large
// buffers that diff takes many GB (it did under mutation testing).
function assertSameBytes(actual, expected) {
  assert.ok(
    Buffer.isBuffer(actual) && actual.equals(expected),
    `bytes differ: got ${actual?.length} bytes, expected ${expected.length}`
  )
}

async function waitForHoldingStatus(
  engine,
  cid,
  expectedStatus = 'active',
  timeout = 5000
) {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    const holding = engine.listHoldings().find(item => item.cid === cid)
    if (holding?.seedStatus === expectedStatus) {
      return holding
    }
    await sleep(25)
  }
  throw new Error(`Holding ${cid} did not reach ${expectedStatus}`)
}

// Prepares a data directory that holds bytes under CID in the node's own drive.
async function seedOwnDriveWithBytes(dataPath, cid, bytes) {
  const setup = new MostBoxEngine({ dataPath, disableNetwork: true })
  await setup.start()
  await setup.stop()
  const { topic } = getCidInfo(cid)
  const store = new Corestore(dataPath, {
    primaryKey: b4a.alloc(32).fill(GLOBAL_SHARED_SEED_STRING),
    unsafe: true,
  })
  const drive = new Hyperdrive(
    store.namespace(cidDriveName(loadOrCreateNodeSeed(dataPath), topic))
  )
  await drive.ready()
  await drive.put('/' + cid, bytes)
  await drive.close()
  await store.close()
  fs.writeFileSync(
    path.join(dataPath, 'node-holdings.json'),
    JSON.stringify([
      {
        cid,
        fileName: 'bad.bin',
        size: bytes.length,
        source: 'manual',
      },
    ])
  )
}

async function waitForSeedActive(engine, cid, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const holding = engine.listHoldings().find(item => item.cid === cid)
    if (holding?.joined) return holding
    await sleep(50)
  }
  throw new Error(`Seed for ${cid} did not become active`)
}

async function waitForHoldingMetric(
  engine,
  cid,
  predicate,
  description,
  timeout = 5000
) {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    const holding = engine.listHoldings().find(item => item.cid === cid)
    if (holding && predicate(holding)) {
      return holding
    }
    await sleep(25)
  }
  throw new Error(`Holding ${cid} did not report ${description}`)
}

async function waitForDownloadStatus(engine, predicate, timeout = 5000) {
  return new Promise((resolve, reject) => {
    let timer = null

    function cleanup() {
      if (timer) clearTimeout(timer)
      engine.off('download:status', handleStatus)
    }

    function handleStatus(event) {
      if (!predicate(event)) return
      cleanup()
      resolve(event)
    }

    timer = setTimeout(() => {
      cleanup()
      reject(new Error('Download status event was not emitted'))
    }, timeout)
    engine.on('download:status', handleStatus)
  })
}

async function waitForChannelMessage(
  engine,
  channelName,
  content,
  timeout = 5000
) {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    const messages = await engine.getChannelMessages(channelName)
    const message = messages.find(item => item.content === content)
    if (message) return message
    await sleep(25)
  }
  throw new Error(`Channel ${channelName} did not receive ${content}`)
}

async function waitForChannelPeerAddress(
  engine,
  channelName,
  address,
  options = {},
  timeout = 5000
) {
  const expected = String(address || '').toLowerCase()
  const start = Date.now()
  while (Date.now() - start < timeout) {
    const peers = engine.getChannelPeers(channelName, options)
    const peer = peers.find(item =>
      item.memberAddresses?.some(member => member.toLowerCase() === expected)
    )
    if (peer) return peer
    await sleep(25)
  }
  throw new Error(
    `Channel ${channelName} did not report online peer ${address}`
  )
}

async function waitForChannelPresenceAddress(
  engine,
  channelName,
  address,
  options = {},
  timeout = 5000
) {
  const expected = String(address || '').toLowerCase()
  const start = Date.now()
  while (Date.now() - start < timeout) {
    const presence = engine.getChannelPresence(channelName, options)
    const entry = presence.find(item => item.address.toLowerCase() === expected)
    if (entry?.online) return entry
    await sleep(25)
  }
  throw new Error(`Channel ${channelName} did not report presence ${address}`)
}

async function withMockedDateNow(timestamp, action) {
  const originalDateNow = Date.now
  Date.now = () => timestamp
  try {
    return await action()
  } finally {
    Date.now = originalDateNow
  }
}

describe('MostBoxEngine (integration)', { timeout: 900000 }, () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'most-engine-test-'))
  const uid = Math.random().toString(36).slice(2, 8)
  let engine

  before(async () => {
    if (!fs.existsSync(tmpDir)) {
      fs.mkdirSync(tmpDir, { recursive: true })
    }
    const dataPath = path.join(tmpDir, 'data')
    fs.mkdirSync(dataPath, { recursive: true })
    engine = new MostBoxEngine({ dataPath })
    await engine.start()
  })

  after(async () => {
    if (engine) {
      await engine.stop().catch(() => {})
    }
    fs.rmSync(tmpDir, { recursive: true, force: true })
  })

  describe('start() and stop()', () => {
    it('starts without error', () => {
      assert.ok(engine)
    })

    it('fails closed instead of deleting data when Corestore identity differs', async () => {
      const mismatchTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-corestore-mismatch-')
      )
      const dataPath = path.join(mismatchTmpDir, 'data')
      fs.mkdirSync(dataPath, { recursive: true })

      const originalReady = Corestore.prototype.ready
      const originalRmSync = fs.rmSync
      const rmTargets = []

      Corestore.prototype.ready = async function readyWithMismatchedIdentity() {
        throw new Error('Another corestore is stored here')
      }
      fs.rmSync = function trackedRmSync(target, options) {
        rmTargets.push(path.resolve(String(target)))
        return originalRmSync.call(this, target, options)
      }

      try {
        const mismatchEngine = new MostBoxEngine({ dataPath })
        await assert.rejects(
          mismatchEngine.start(),
          err =>
            err.code === 'PERSISTENCE_ERROR' &&
            err.details?.reason === 'CORESTORE_IDENTITY_MISMATCH'
        )
        assert.strictEqual(rmTargets.includes(path.resolve(dataPath)), false)
      } finally {
        Corestore.prototype.ready = originalReady
        fs.rmSync = originalRmSync
        fs.rmSync(mismatchTmpDir, { recursive: true, force: true })
      }
    })

    it('does not lock Corestore when node identity persistence fails', async () => {
      const identityTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-node-identity-failure-')
      )
      const dataPath = path.join(identityTmpDir, 'data')
      const originalLinkSync = fs.linkSync
      let retryEngine

      fs.linkSync = function failNodeIdentityLink(existingPath, newPath) {
        if (String(newPath).endsWith('node-identity.json')) {
          const err = new Error('simulated read-only filesystem')
          err.code = 'EACCES'
          throw err
        }
        return originalLinkSync.call(this, existingPath, newPath)
      }

      try {
        const failingEngine = new MostBoxEngine({
          dataPath,
          disableNetwork: true,
        })
        await assert.rejects(
          failingEngine.start(),
          err =>
            err.code === 'PERSISTENCE_ERROR' &&
            err.details?.reason === 'NODE_IDENTITY_SAVE_FAILED'
        )

        fs.linkSync = originalLinkSync
        retryEngine = new MostBoxEngine({ dataPath, disableNetwork: true })
        await retryEngine.start()
        assert.ok(retryEngine.getNodeId())
      } finally {
        fs.linkSync = originalLinkSync
        if (retryEngine) await retryEngine.stop().catch(() => {})
        fs.rmSync(identityTmpDir, { recursive: true, force: true })
      }
    })

    it('getNodeId returns a hex string', () => {
      const nodeId = engine.getNodeId()
      assert.strictEqual(typeof nodeId, 'string')
      assert.ok(nodeId.length > 0)
      assert.ok(/^[0-9a-f]+$/i.test(nodeId))
    })

    it('keeps the node ID stable across engine restarts', async () => {
      const dataPath = path.join(tmpDir, 'node-id-restart-data')
      let firstEngine
      let secondEngine

      try {
        firstEngine = new MostBoxEngine({ dataPath })
        await firstEngine.start()
        const firstNodeId = firstEngine.getNodeId()
        await firstEngine.stop()
        firstEngine = null

        secondEngine = new MostBoxEngine({ dataPath })
        await secondEngine.start()

        assert.strictEqual(secondEngine.getNodeId(), firstNodeId)
      } finally {
        if (firstEngine) await firstEngine.stop().catch(() => {})
        if (secondEngine) await secondEngine.stop().catch(() => {})
        fs.rmSync(dataPath, { recursive: true, force: true })
      }
    })

    it('getNetworkStatus returns correct structure', () => {
      const status = engine.getNetworkStatus()
      assert.strictEqual(typeof status.peers, 'number')
      assert.strictEqual(status.relayConfigured, false)
      assert.strictEqual(typeof status.status, 'string')
      assert.ok(['connected', 'waiting'].includes(status.status))
    })
  })

  describe('publishFile()', () => {
    it('publishes a file from Buffer and returns CID', async () => {
      const content = Buffer.from('hello world')
      const result = await engine.publishFile(content, 'test.txt')

      assert.ok(result.cid)
      assert.ok(result.cid.startsWith('bafkrei'))
      assert.strictEqual(result.fileName, 'test.txt')
      assert.strictEqual(result.link, `most://${result.cid}?filename=test.txt`)
    })

    it('publishes a file from path and returns CID', async () => {
      const filePath = path.join(tmpDir, 'publish-path.txt')
      fs.writeFileSync(filePath, 'content from file')

      const result = await engine.publishFile(filePath, 'from-path.txt')

      assert.ok(result.cid)
      assert.strictEqual(result.fileName, 'from-path.txt')
    })

    it('serializes concurrent publishes for the same CID', async () => {
      const filePath = path.join(tmpDir, `concurrent-publish-${uid}.bin`)
      const fileName = `concurrent-publish-${uid}.bin`
      fs.writeFileSync(filePath, Buffer.alloc(1024 * 1024, 7))

      const [first, second] = await Promise.all([
        engine.publishFile(filePath, fileName),
        engine.publishFile(filePath, `${fileName}.copy`),
      ])

      assert.strictEqual(first.cid, second.cid)
      assert.strictEqual(second.fileName, first.fileName)
      assert.ok([first, second].some(result => result.alreadyExists === true))

      const records = engine
        .listPublishedFiles()
        .filter(file => file.cid === first.cid)
      assert.strictEqual(records.length, 1)
    })

    it('surfaces metadata persistence failures while publishing', async () => {
      const persistenceTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-persist-failure-')
      )
      const dataPath = path.join(persistenceTmpDir, 'data')
      const persistenceEngine = new MostBoxEngine({
        dataPath,
        disableNetwork: true,
      })
      const originalOpenSync = fs.openSync

      try {
        await persistenceEngine.start()
        fs.openSync = function openSyncWithFailure(target, flags, mode) {
          const targetPath = String(target)
          if (
            targetPath.includes('published-files.json') &&
            targetPath.endsWith('.tmp')
          ) {
            throw new Error('disk full')
          }
          return originalOpenSync.call(this, target, flags, mode)
        }

        await assert.rejects(
          persistenceEngine.publishFile(
            Buffer.from('metadata persistence failure'),
            'persist-failure.txt'
          ),
          err =>
            err.code === 'PERSISTENCE_ERROR' &&
            err.details?.metadata === 'published files'
        )
      } finally {
        fs.openSync = originalOpenSync
        await persistenceEngine.stop().catch(() => {})
        fs.rmSync(persistenceTmpDir, { recursive: true, force: true })
      }
    })

    it('recovers published metadata from the last valid backup', async () => {
      const recoveryTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-metadata-recovery-')
      )
      const dataPath = path.join(recoveryTmpDir, 'data')
      const metadataPath = path.join(dataPath, 'published-files.json')
      let firstEngine
      let recoveredEngine

      try {
        firstEngine = new MostBoxEngine({ dataPath, disableNetwork: true })
        await firstEngine.start()
        const published = await firstEngine.publishFile(
          Buffer.from('recover published metadata'),
          'recovered.txt'
        )
        await firstEngine.stop()
        firstEngine = null

        assert.ok(fs.existsSync(`${metadataPath}.bak`))
        fs.writeFileSync(metadataPath, '{broken', 'utf-8')

        recoveredEngine = new MostBoxEngine({
          dataPath,
          disableNetwork: true,
        })
        await recoveredEngine.start()

        assert.ok(
          recoveredEngine
            .listPublishedFiles()
            .some(file => file.cid === published.cid)
        )
        assert.doesNotThrow(() =>
          JSON.parse(fs.readFileSync(metadataPath, 'utf-8'))
        )
        assert.strictEqual(
          fs
            .readdirSync(dataPath)
            .filter(name => name.startsWith('published-files.json.corrupt-'))
            .length,
          1
        )
      } finally {
        if (firstEngine) await firstEngine.stop().catch(() => {})
        if (recoveredEngine) await recoveredEngine.stop().catch(() => {})
        fs.rmSync(recoveryTmpDir, { recursive: true, force: true })
      }
    })

    it('fails closed and releases resources when metadata generations are corrupt', async () => {
      const corruptTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-metadata-corrupt-')
      )
      const dataPath = path.join(corruptTmpDir, 'data')
      const metadataPath = path.join(dataPath, 'published-files.json')
      let setupEngine
      let damagedEngine
      let replacementEngine

      try {
        setupEngine = new MostBoxEngine({ dataPath, disableNetwork: true })
        await setupEngine.start()
        await setupEngine.stop()
        setupEngine = null

        fs.writeFileSync(metadataPath, '{primary', 'utf-8')
        fs.writeFileSync(`${metadataPath}.bak`, '{backup', 'utf-8')
        damagedEngine = new MostBoxEngine({
          dataPath,
          disableNetwork: true,
        })

        await assert.rejects(
          damagedEngine.start(),
          error =>
            error.code === 'PERSISTENCE_ERROR' &&
            error.details?.metadata === 'published files'
        )
        assert.strictEqual(fs.readFileSync(metadataPath, 'utf-8'), '{primary')
        assert.strictEqual(
          fs.readFileSync(`${metadataPath}.bak`, 'utf-8'),
          '{backup'
        )

        fs.rmSync(metadataPath, { force: true })
        fs.rmSync(`${metadataPath}.bak`, { force: true })
        replacementEngine = new MostBoxEngine({
          dataPath,
          disableNetwork: true,
        })
        await replacementEngine.start()
      } finally {
        if (setupEngine) await setupEngine.stop().catch(() => {})
        if (damagedEngine) await damagedEngine.stop().catch(() => {})
        if (replacementEngine) await replacementEngine.stop().catch(() => {})
        fs.rmSync(corruptTmpDir, { recursive: true, force: true })
      }
    })

    it('same content produces same CID', async () => {
      const content = Buffer.from('identical content')

      const result1 = await engine.publishFile(content, 'file1.txt')
      const result2 = await engine.publishFile(content, 'file2.txt')

      assert.strictEqual(result1.cid, result2.cid)
      assert.strictEqual(result2.alreadyExists, true)
    })

    it('reopens the drive when publish sees a closed session', async () => {
      const content = Buffer.from('publish after closed drive session')
      const { cid } = await calculateCid(content)
      const cidString = cid.toString()
      const originalCreateWriteStream = Hyperdrive.prototype.createWriteStream
      let injected = false

      Hyperdrive.prototype.createWriteStream =
        function createWriteStreamWithClosedSession(name, opts) {
          if (!injected && name === `/${cidString}`) {
            injected = true
            throw HypercoreError.SESSION_CLOSED(
              'Cannot append to a closed session',
              this.discoveryKey
            )
          }
          return originalCreateWriteStream.call(this, name, opts)
        }

      try {
        const result = await engine.publishFile(content, 'closed-drive.txt')
        const stored = await engine.readFileRaw(result.cid, { public: true })

        assert.strictEqual(injected, true)
        assert.strictEqual(result.cid, cidString)
        assert.deepStrictEqual(stored.buffer, content)
      } finally {
        Hyperdrive.prototype.createWriteStream = originalCreateWriteStream
      }
    })

    it('retries publish when a drive write stalls', async () => {
      const stallTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-publish-stall-')
      )
      const dataPath = path.join(stallTmpDir, 'data')
      const content = Buffer.from('publish after stalled drive write')
      const { cid } = await calculateCid(content)
      const cidString = cid.toString()
      const originalCreateWriteStream = Hyperdrive.prototype.createWriteStream
      let stallEngine
      let injected = false

      Hyperdrive.prototype.createWriteStream =
        function createWriteStreamWithStalledFinal(name, opts) {
          if (!injected && name === `/${cidString}`) {
            injected = true
            return new Writable({
              write(_chunk, _encoding, callback) {
                callback()
              },
              final() {},
              destroy(_err, callback) {
                callback()
              },
            })
          }
          return originalCreateWriteStream.call(this, name, opts)
        }

      try {
        stallEngine = new MostBoxEngine({
          dataPath,
          disableNetwork: true,
          publishWriteStallTimeout: 500,
        })
        await stallEngine.start()

        const result = await stallEngine.publishFile(content, 'stalled.txt')
        const stored = await stallEngine.readFileRaw(result.cid, {
          public: true,
        })

        assert.strictEqual(injected, true)
        assert.strictEqual(result.cid, cidString)
        assert.deepStrictEqual(stored.buffer, content)
      } finally {
        Hyperdrive.prototype.createWriteStream = originalCreateWriteStream
        if (stallEngine) await stallEngine.stop().catch(() => {})
        fs.rmSync(stallTmpDir, { recursive: true, force: true })
      }
    })

    it('reopens the drive when checking local CID content sees a closed session', async () => {
      const result = await engine.publishFile(
        Buffer.from('local check after closed drive session'),
        'closed-local-check.txt'
      )
      const originalEntry = Hyperdrive.prototype.entry
      let injected = false

      Hyperdrive.prototype.entry = async function entryWithClosedSession(
        name,
        opts
      ) {
        if (!injected && name === `/${result.cid}`) {
          injected = true
          throw HypercoreError.SESSION_CLOSED(
            'Cannot append to a closed session',
            this.discoveryKey
          )
        }
        return originalEntry.call(this, name, opts)
      }

      try {
        const availability = await engine.getLocalCidAvailability(result.link)

        assert.strictEqual(injected, true)
        assert.ok(availability)
        assert.strictEqual(availability.cid, result.cid)
        assert.strictEqual(availability.localAvailable, true)
      } finally {
        Hyperdrive.prototype.entry = originalEntry
      }
    })

    it('keeps one published record per CID even when folders differ', async () => {
      const content = Buffer.from(`unique cid record ${Date.now()}`)

      const result1 = await engine.publishFile(content, 'folder-a/same.txt')
      const result2 = await engine.publishFile(content, 'folder-b/same.txt')
      const records = engine
        .listPublishedFiles()
        .filter(file => file.cid === result1.cid)

      assert.strictEqual(result1.cid, result2.cid)
      assert.strictEqual(result2.alreadyExists, true)
      assert.strictEqual(records.length, 1)
      assert.strictEqual(records[0].fileName, 'folder-a/same.txt')
    })

    it('rewrites content when an existing CID record has no local blocks', async () => {
      const repairTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-publish-repair-')
      )
      const dataPath = path.join(repairTmpDir, 'data')
      const content = Buffer.from('repair metadata-only duplicate publish')
      const { cid } = await calculateCid(content)
      const cidString = cid.toString()
      const driveName = cidDriveName(
        loadOrCreateNodeSeed(dataPath),
        getCidInfo(cidString).topic
      )
      let setupEngine
      let repairEngine

      try {
        setupEngine = new MostBoxEngine({
          dataPath,
          disableNetwork: true,
          downloadTimeout: 100,
        })
        await setupEngine.start()
        await setupEngine.stop()
        setupEngine = null

        fs.writeFileSync(
          path.join(dataPath, 'published-files.json'),
          JSON.stringify(
            {
              __local__: [
                {
                  fileName: 'chat-file/old/repair.jpg',
                  cid: cidString,
                  driveName,
                  size: content.length,
                  source: 'published',
                  publishedAt: new Date().toISOString(),
                  starred: false,
                },
              ],
            },
            null,
            2
          )
        )

        repairEngine = new MostBoxEngine({
          dataPath,
          disableNetwork: true,
          downloadTimeout: 100,
        })
        await repairEngine.start()

        const result = await repairEngine.publishFile(
          content,
          'chat-file/new/repair.jpg'
        )
        const readResult = await repairEngine.readFileRaw(cidString, {
          public: true,
        })

        assert.strictEqual(result.cid, cidString)
        assert.strictEqual(result.fileName, 'chat-file/new/repair.jpg')
        assert.deepStrictEqual(readResult.buffer, content)
      } finally {
        if (setupEngine) await setupEngine.stop().catch(() => {})
        if (repairEngine) await repairEngine.stop().catch(() => {})
        fs.rmSync(repairTmpDir, { recursive: true, force: true })
      }
    })

    it('rejects duplicate names in the same folder for different CIDs', async () => {
      await engine.publishFile(Buffer.from('same folder one'), 'dup/name.txt')

      await assert.rejects(
        engine.publishFile(Buffer.from('same folder two'), 'dup/name.txt'),
        /已有同名文件/
      )
    })

    it('allows the same filename in different folders for different CIDs', async () => {
      const result1 = await engine.publishFile(
        Buffer.from('different folder one'),
        'folder-one/name.txt'
      )
      const result2 = await engine.publishFile(
        Buffer.from('different folder two'),
        'folder-two/name.txt'
      )

      assert.notStrictEqual(result1.cid, result2.cid)
      assert.strictEqual(result1.fileName, 'folder-one/name.txt')
      assert.strictEqual(result2.fileName, 'folder-two/name.txt')
    })

    it('different content produces different CID', async () => {
      const content1 = Buffer.from('content A')
      const content2 = Buffer.from('content B')

      const result1 = await engine.publishFile(content1, 'a.txt')
      const result2 = await engine.publishFile(content2, 'b.txt')

      assert.notStrictEqual(result1.cid, result2.cid)
    })

    it('requires filename for Buffer content', async () => {
      await assert.rejects(
        engine.publishFile(Buffer.from('test')),
        /fileName is required/
      )
    })
  })

  describe('publishCollection()', () => {
    it('shares a file-library folder as a UnixFS directory collection', async () => {
      const folderName = `share-folder-${uid}`
      const first = await engine.publishFile(
        Buffer.from(`share folder first ${uid}`),
        `${folderName}/S01E01.txt`
      )
      const second = await engine.publishFile(
        Buffer.from(`share folder second ${uid}`),
        `${folderName}/S01E02.txt`
      )

      const result = await engine.shareFolder(folderName)

      assert.strictEqual(result.kind, 'collection')
      assert.strictEqual(result.fileName, folderName)
      assert.strictEqual(result.fileCount, 2)
      assert.deepStrictEqual(
        result.files.map(file => file.path),
        ['S01E01.txt', 'S01E02.txt']
      )
      assert.strictEqual(
        result.link,
        `most://${result.cid}?filename=${folderName}`
      )

      const holdings = engine.listHoldings()
      assert.ok(holdings.some(holding => holding.cid === result.cid))
      assert.ok(holdings.some(holding => holding.cid === first.cid))
      assert.ok(holdings.some(holding => holding.cid === second.cid))
      assert.ok(
        !engine.listPublishedFiles().some(file => file.cid === result.cid)
      )

      const folderShares = await engine.listFolderSharesWithAvailability()
      assert.strictEqual(folderShares.length, 1)
      assert.strictEqual(folderShares[0].cid, result.cid)
      assert.strictEqual(folderShares[0].folderShare, true)
      assert.strictEqual(folderShares[0].localAvailable, true)

      const collection = await engine.getCollection(result.cid)
      assert.ok(collection.files.every(file => file.localAvailable === true))
    })

    it('shares a file-library folder without buffering files through readFileRaw', async () => {
      const folderName = `stream-folder-${uid}`
      await engine.publishFile(
        Buffer.from(`stream folder first ${uid}`),
        `${folderName}/one.txt`
      )
      await engine.publishFile(
        Buffer.from(`stream folder second ${uid}`),
        `${folderName}/two.txt`
      )
      const originalReadFileRaw = engine.readFileRaw
      engine.readFileRaw = async () => {
        throw new Error('readFileRaw should not be used for folder sharing')
      }

      try {
        const result = await engine.shareFolder(folderName)
        assert.strictEqual(result.kind, 'collection')
        assert.deepStrictEqual(
          result.files.map(file => file.path),
          ['one.txt', 'two.txt']
        )
      } finally {
        engine.readFileRaw = originalReadFileRaw
      }
    })

    it('shares an existing folder when only collection manifest space is available', async () => {
      const capacityTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-folder-manifest-capacity-')
      )
      const dataPath = path.join(capacityTmpDir, 'data')
      const folderName = `manifest-capacity-${uid}`
      const firstContent = Buffer.alloc(4096, 'a')
      const secondContent = Buffer.alloc(4096, 'b')
      const originalStatfsSync = fs.statfsSync
      let capacityEngine

      try {
        capacityEngine = new MostBoxEngine({
          dataPath,
          disableNetwork: true,
        })
        await capacityEngine.start()
        await capacityEngine.publishFile(firstContent, `${folderName}/one.bin`)
        await capacityEngine.publishFile(secondContent, `${folderName}/two.bin`)

        const directory = await calculateDirectoryCid([
          { path: `${folderName}/one.bin`, content: firstContent },
          { path: `${folderName}/two.bin`, content: secondContent },
        ])
        const manifestBytes = [...directory.blocks.values()].reduce(
          (sum, block) => sum + block.length,
          0
        )
        assert.ok(manifestBytes > 0)
        assert.ok(manifestBytes < directory.totalSize)

        const availableBytes = BigInt(manifestBytes + 1)
        fs.statfsSync = () => ({
          bsize: 1n,
          blocks: availableBytes,
          bfree: availableBytes,
          bavail: availableBytes,
        })

        const result = await capacityEngine.shareFolder(folderName)

        assert.strictEqual(result.kind, 'collection')
        assert.strictEqual(result.cid, directory.cid.toString())
      } finally {
        fs.statfsSync = originalStatfsSync
        if (capacityEngine) await capacityEngine.stop().catch(() => {})
        fs.rmSync(capacityTmpDir, { recursive: true, force: true })
      }
    })

    it('keeps a collection manifest seeded after all child files are deleted', async () => {
      const folderName = `virtual-folder-${uid}`
      const first = await engine.publishFile(
        Buffer.from(`virtual folder first ${uid}`),
        `${folderName}/one.txt`
      )
      const second = await engine.publishFile(
        Buffer.from(`virtual folder second ${uid}`),
        `${folderName}/two.txt`
      )

      const result = await engine.shareFolder(folderName)

      await engine.deletePublishedFile(first.cid)
      await engine.deletePublishedFile(second.cid)

      const holdings = engine.listHoldings()
      assert.ok(
        holdings.some(
          holding => holding.cid === result.cid && holding.kind === 'collection'
        )
      )
      assert.ok(!holdings.some(holding => holding.cid === first.cid))
      assert.ok(!holdings.some(holding => holding.cid === second.cid))

      const collection = await engine.getCollection(result.cid)
      assert.deepStrictEqual(
        collection.files.map(file => file.path),
        ['one.txt', 'two.txt']
      )
      assert.ok(collection.files.every(file => file.localAvailable === false))

      const availability = await engine.checkDownloadAvailability(result.link, {
        timeout: 100,
      })
      assert.strictEqual(availability.available, true)
      assert.strictEqual(availability.kind, 'collection')
      assert.strictEqual(availability.availabilityScope, 'collection-manifest')
      assert.strictEqual(availability.localAvailableCount, 0)
      assert.strictEqual(availability.missingLocalCount, 2)
      assert.ok(availability.files.every(file => file.localAvailable === false))

      const publishedCollection = await engine.publishCollection(
        [
          {
            path: 'Published/only.txt',
            content: Buffer.from(`published collection ${uid}`),
          },
        ],
        `published-collection-${uid}`
      )

      assert.ok(
        engine
          .listHoldings()
          .some(holding => holding.cid === publishedCollection.cid)
      )
      assert.ok(
        publishedCollection.files.every(file =>
          engine.listHoldings().some(holding => holding.cid === file.cid)
        )
      )

      await engine.deletePublishedFile(publishedCollection.cid)

      assert.ok(
        !engine
          .listHoldings()
          .some(holding => holding.cid === publishedCollection.cid)
      )
      assert.ok(
        publishedCollection.files.every(
          file =>
            !engine.listHoldings().some(holding => holding.cid === file.cid)
        )
      )

      assert.ok(
        !engine
          .listPublishedFiles()
          .some(file => file.cid === publishedCollection.cid)
      )
      await assert.rejects(
        engine.readFileRaw(publishedCollection.cid),
        /File not found/
      )
    })

    it('rejects sharing a folder with files that are not locally readable', async () => {
      const shareTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-share-folder-missing-')
      )
      const owner = '0x5151515151515151515151515151515151515151'
      let sourceEngine
      let targetEngine

      try {
        sourceEngine = new MostBoxEngine({
          dataPath: path.join(shareTmpDir, 'source'),
          disableNetwork: true,
        })
        targetEngine = new MostBoxEngine({
          dataPath: path.join(shareTmpDir, 'target'),
          disableNetwork: true,
        })
        await sourceEngine.start()
        await targetEngine.start()

        await sourceEngine.publishFile(
          Buffer.from('metadata only folder item'),
          'metadata-only/file.txt',
          { ownerAddress: owner }
        )
        await targetEngine.importUserData(
          owner,
          sourceEngine.exportUserData(owner)
        )

        await assert.rejects(
          targetEngine.shareFolder('metadata-only', { ownerAddress: owner }),
          /not locally available/
        )
      } finally {
        if (sourceEngine) await sourceEngine.stop().catch(() => {})
        if (targetEngine) await targetEngine.stop().catch(() => {})
        fs.rmSync(shareTmpDir, { recursive: true, force: true })
      }
    })

    it('publishes a UnixFS directory collection and seeds child files', async () => {
      const result = await engine.publishCollection(
        [
          { path: 'Show/S01E01.txt', content: Buffer.from('episode 1') },
          { path: 'Show/S01E02.txt', content: Buffer.from('episode 2') },
        ],
        'Show'
      )

      assert.strictEqual(result.kind, 'collection')
      assert.strictEqual(result.fileName, 'Show')
      assert.strictEqual(result.fileCount, 2)
      assert.strictEqual(result.files.length, 2)
      assert.ok(result.cid.startsWith('bafy'))
      assert.strictEqual(result.link, `most://${result.cid}?filename=Show`)

      const records = engine
        .listPublishedFiles()
        .filter(file => file.cid === result.cid)
      assert.strictEqual(records.length, 1)
      assert.strictEqual(records[0].kind, 'collection')
      assert.strictEqual(records[0].fileCount, 2)
      assert.strictEqual(records[0].localAvailable, true)

      const childHoldings = result.files.map(file =>
        engine.listHoldings().find(holding => holding.cid === file.cid)
      )
      assert.ok(childHoldings.every(Boolean))
      assert.ok(
        engine.listHoldings().some(holding => holding.cid === result.cid)
      )
    })

    it('reads collection files with local availability from holdings', async () => {
      const result = await engine.publishCollection(
        [
          { path: 'Show/S01E01.txt', content: Buffer.from('episode 1') },
          { path: 'Show/S01E02.txt', content: Buffer.from('episode 2') },
        ],
        'Show'
      )

      const collection = await engine.getCollection(result.cid)

      assert.strictEqual(collection.kind, 'collection')
      assert.strictEqual(collection.cid, result.cid)
      assert.deepStrictEqual(
        collection.files.map(file => file.path),
        ['S01E01.txt', 'S01E02.txt']
      )
      assert.ok(collection.files.every(file => file.localAvailable === true))
      assert.ok(collection.files.every(file => file.seedStatus === 'active'))
    })

    it('rejects collection DAG-PB blocks whose content does not match the CID', async () => {
      const result = await engine.publishCollection(
        [{ path: 'Tamper/good.txt', content: Buffer.from('good content') }],
        `tamper-${uid}`
      )
      const tampered = await calculateDirectoryCid([
        { path: 'Tamper/bad.txt', content: Buffer.from('bad content') },
      ])
      assert.notStrictEqual(tampered.cid.toString(), result.cid)
      const tamperedBlock = tampered.blocks.get(tampered.cid.toString())
      const originalCreateReadStream = Hyperdrive.prototype.createReadStream
      Hyperdrive.prototype.createReadStream = function createTamperedStream(
        key,
        ...args
      ) {
        if (String(key) === `/${result.cid}`) {
          return Readable.from([tamperedBlock])
        }
        return originalCreateReadStream.call(this, key, ...args)
      }

      try {
        await assert.rejects(
          () => engine.getCollection(result.cid),
          /UnixFS block CID mismatch/
        )
      } finally {
        Hyperdrive.prototype.createReadStream = originalCreateReadStream
      }
    })

    it('rejects nested collection DAG-PB blocks whose content does not match the CID', async () => {
      const files = [
        {
          path: 'Nested/Sub/good.txt',
          content: Buffer.from('nested good content'),
        },
      ]
      const result = await engine.publishCollection(files, `nested-${uid}`)
      const directory = await calculateDirectoryCid(files)
      const childCid = [...directory.blocks.keys()].find(
        blockCid => blockCid !== result.cid
      )
      const tampered = await calculateDirectoryCid([
        {
          path: 'Nested/Sub/bad.txt',
          content: Buffer.from('nested bad content'),
        },
      ])
      const tamperedBlock = [...tampered.blocks.entries()].find(
        ([blockCid]) => blockCid !== tampered.cid.toString()
      )?.[1]
      assert.ok(childCid)
      assert.ok(tamperedBlock)
      const originalCreateReadStream = Hyperdrive.prototype.createReadStream
      Hyperdrive.prototype.createReadStream = function createTamperedStream(
        key,
        ...args
      ) {
        if (String(key) === `/.unixfs/${childCid}`) {
          return Readable.from([tamperedBlock])
        }
        return originalCreateReadStream.call(this, key, ...args)
      }

      try {
        await assert.rejects(
          () => engine.getCollection(result.cid),
          /UnixFS block CID mismatch/
        )
      } finally {
        Hyperdrive.prototype.createReadStream = originalCreateReadStream
      }
    })

    it('downloads selected collection files and leaves others unavailable', async () => {
      const collectionTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-collection-partial-')
      )
      let publisher
      let downloader
      let replication

      try {
        publisher = new MostBoxEngine({
          dataPath: path.join(collectionTmpDir, 'publisher'),
          downloadTimeout: 5000,
        })
        downloader = new MostBoxEngine({
          dataPath: path.join(collectionTmpDir, 'downloader'),
          downloadTimeout: 5000,
        })
        await publisher.start()
        await downloader.start()

        const publishResult = await publisher.publishCollection(
          [
            { path: 'Show/S01E01.txt', content: Buffer.from('episode 1') },
            { path: 'Show/S01E02.txt', content: Buffer.from('episode 2') },
          ],
          'Show'
        )
        const download = downloader.downloadFile(publishResult.link, null, {
          selectedPaths: ['S01E02.txt'],
        })

        await sleep(100)
        replication = publisher.replicateWith(downloader)
        const result = await download
        const collection = await downloader.getCollection(publishResult.cid)

        assert.strictEqual(result.kind, 'collection')
        assert.deepStrictEqual(
          result.files.map(file => file.path),
          ['S01E02.txt']
        )
        assert.strictEqual(
          collection.files.find(file => file.path === 'S01E01.txt')
            .localAvailable,
          false
        )
        assert.strictEqual(
          collection.files.find(file => file.path === 'S01E02.txt')
            .localAvailable,
          true
        )
      } finally {
        replication?.close()
        if (publisher) await publisher.stop().catch(() => {})
        if (downloader) await downloader.stop().catch(() => {})
        fs.rmSync(collectionTmpDir, { recursive: true, force: true })
      }
    })

    it('adds downloaded collection children to the file library folder', async () => {
      const folderTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-collection-folder-')
      )
      let publisher
      let downloader
      let replication

      try {
        publisher = new MostBoxEngine({
          dataPath: path.join(folderTmpDir, 'publisher'),
          downloadTimeout: 5000,
        })
        downloader = new MostBoxEngine({
          dataPath: path.join(folderTmpDir, 'downloader'),
          downloadTimeout: 5000,
        })
        await publisher.start()
        await downloader.start()

        const publishResult = await publisher.publishCollection(
          [
            { path: 'Shots/one.txt', content: Buffer.from('one') },
            { path: 'Shots/two.txt', content: Buffer.from('two') },
          ],
          'Shots'
        )

        const download = downloader.downloadFile(publishResult.link, null, {
          timeout: 5000,
        })
        await sleep(100)
        replication = publisher.replicateWith(downloader)
        await download

        const records = downloader.listPublishedFiles()
        assert.deepStrictEqual(records.map(file => file.fileName).sort(), [
          'Shots/one.txt',
          'Shots/two.txt',
        ])
        assert.strictEqual(
          records.some(file => file.cid === publishResult.cid),
          false
        )
        const rootHolding = downloader
          .listHoldings()
          .find(holding => holding.cid === publishResult.cid)
        assert.ok(rootHolding)
        assert.strictEqual(rootHolding.size, 0)
        const localAvailability = await downloader.getLocalCidAvailability(
          publishResult.link
        )
        assert.strictEqual(localAvailability.alreadyExists, true)
        const downloadAvailability = await downloader.checkDownloadAvailability(
          publishResult.link,
          { timeout: 100 }
        )
        assert.strictEqual(downloadAvailability.alreadyExists, true)
        const repeatDownload = await downloader.downloadFile(
          publishResult.link,
          null,
          {
            timeout: 100,
          }
        )
        assert.strictEqual(repeatDownload.alreadyExists, true)
        assert.strictEqual(repeatDownload.kind, 'collection')
      } finally {
        replication?.close()
        if (publisher) await publisher.stop().catch(() => {})
        if (downloader) await downloader.stop().catch(() => {})
        fs.rmSync(folderTmpDir, { recursive: true, force: true })
      }
    })

    it('tells the files of this account from those of others on the node', async () => {
      const owner = `0x${'a1'.repeat(20)}`
      const other = `0x${'b2'.repeat(20)}`
      const uid = crypto.randomUUID()
      const collection = await engine.publishCollection(
        [
          { path: 'Pics/one.txt', content: Buffer.from(`one ${uid}`) },
          { path: 'Pics/two.txt', content: Buffer.from(`two ${uid}`) },
        ],
        'Pics',
        { ownerAddress: owner }
      )
      const states = async ownerAddress => {
        const result = await engine.checkDownloadAvailability(collection.link, {
          ownerAddress,
        })
        return [
          result.alreadyExists,
          result.localAvailableCount,
          result.files.map(file => file.alreadyExists),
        ]
      }

      assert.deepStrictEqual(await states(owner), [true, 2, [true, true]])
      assert.deepStrictEqual(await states(other), [false, 2, [false, false]])

      await engine.downloadFile(collection.link, null, {
        ownerAddress: other,
        selectedPaths: ['one.txt'],
      })
      assert.deepStrictEqual(await states(other), [false, 2, [true, false]])
    })

    it('keeps a collection task when no child files are currently downloadable', async () => {
      const failureTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-collection-failure-')
      )
      let publisher
      let downloader
      let replication

      try {
        publisher = new MostBoxEngine({
          dataPath: path.join(failureTmpDir, 'publisher'),
          downloadTimeout: 2000,
        })
        downloader = new MostBoxEngine({
          dataPath: path.join(failureTmpDir, 'downloader'),
          downloadTimeout: 2000,
        })
        await publisher.start()
        await downloader.start()

        const publishResult = await publisher.publishCollection(
          [{ path: 'Broken/only.txt', content: Buffer.from('missing child') }],
          'Broken',
          { seedChildFiles: false }
        )

        const taskId = 'collection-missing-child-download'
        const parentStatusEvents = []
        downloader.on('download:status', event => {
          if (event.taskId === taskId) parentStatusEvents.push(event)
        })

        replication = publisher.replicateWith(downloader)
        await sleep(100)
        const download = downloader.downloadFile(publishResult.link, taskId, {
          timeout: 2000,
        })
        const result = await download
        assert.strictEqual(result.kind, 'collection')
        assert.strictEqual(result.partial, true)
        assert.strictEqual(result.downloadedFileCount, 0)
        assert.strictEqual(result.unavailableFileCount, 1)
        assert.deepStrictEqual(
          result.unavailableFiles.map(file => file.path),
          ['only.txt']
        )
        assert.ok(
          parentStatusEvents.some(
            event =>
              event.status === 'finding-peers' &&
              event.file === 'Broken/only.txt'
          )
        )

        assert.strictEqual(
          downloader
            .listPublishedFiles()
            .some(file => file.cid === publishResult.cid),
          false
        )
        assert.strictEqual(
          downloader
            .listPublishedFiles()
            .some(file => file.cid === publishResult.files[0].cid),
          false
        )
        assert.ok(
          downloader
            .listHoldings()
            .some(holding => holding.cid === publishResult.cid)
        )
        const collection = await downloader.getCollection(publishResult.cid)
        assert.strictEqual(collection.files[0].localAvailable, false)
      } finally {
        replication?.close()
        if (publisher) await publisher.stop().catch(() => {})
        if (downloader) await downloader.stop().catch(() => {})
        fs.rmSync(failureTmpDir, { recursive: true, force: true })
      }
    })

    it('keeps collection children that finished before a later child fails', async () => {
      const partialTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-collection-partial-')
      )
      let publisher
      let downloader
      let replication

      try {
        publisher = new MostBoxEngine({
          dataPath: path.join(partialTmpDir, 'publisher'),
          downloadTimeout: 2000,
        })
        downloader = new MostBoxEngine({
          dataPath: path.join(partialTmpDir, 'downloader'),
          downloadTimeout: 2000,
        })
        await publisher.start()
        await downloader.start()

        const firstContent = Buffer.from('downloaded child')
        const publishResult = await publisher.publishCollection(
          [
            { path: 'Partial/one.txt', content: firstContent },
            { path: 'Partial/two.txt', content: Buffer.from('missing child') },
          ],
          'Partial',
          { seedChildFiles: false }
        )
        await publisher.publishFile(firstContent, 'one.txt', {
          addToLibrary: false,
        })

        const taskId = 'collection-partial-download'
        const progressEvents = []
        const successEvents = []
        downloader.on('download:progress', event => {
          if (event.taskId === taskId) progressEvents.push(event)
        })
        downloader.on('download:success', event => {
          successEvents.push(event)
        })

        replication = publisher.replicateWith(downloader)
        await sleep(100)
        const download = downloader.downloadFile(publishResult.link, taskId, {
          timeout: 2000,
        })
        const result = await download

        assert.strictEqual(result.kind, 'collection')
        assert.strictEqual(result.partial, true)
        assert.strictEqual(result.downloadedFileCount, 1)
        assert.strictEqual(result.unavailableFileCount, 1)
        assert.deepStrictEqual(
          result.files.map(file => file.path),
          ['one.txt']
        )
        assert.deepStrictEqual(
          result.unavailableFiles.map(file => file.path),
          ['two.txt']
        )

        const records = downloader.listPublishedFiles()
        assert.deepStrictEqual(records.map(file => file.fileName).sort(), [
          'Partial/one.txt',
        ])
        assert.strictEqual(
          records.some(file => file.cid === publishResult.cid),
          false
        )
        assert.ok(
          downloader
            .listHoldings()
            .some(holding => holding.cid === publishResult.cid)
        )
        const collection = await downloader.getCollection(publishResult.cid)
        assert.strictEqual(
          collection.files.find(file => file.path === 'one.txt').localAvailable,
          true
        )
        assert.strictEqual(
          collection.files.find(file => file.path === 'two.txt').localAvailable,
          false
        )
        assert.deepStrictEqual(
          progressEvents.map(event => ({
            collection: event.collection,
            completedFiles: event.completedFiles,
            totalFiles: event.totalFiles,
            unavailableFileCount: event.unavailableFileCount,
            percent: event.percent,
          })),
          [
            {
              collection: true,
              completedFiles: 1,
              totalFiles: 2,
              unavailableFileCount: 0,
              percent: 50,
            },
            {
              collection: true,
              completedFiles: 1,
              totalFiles: 2,
              unavailableFileCount: 1,
              percent: 100,
            },
          ]
        )
        assert.deepStrictEqual(
          successEvents.filter(event =>
            String(event.taskId || '').startsWith(`${taskId}_`)
          ),
          []
        )
        const parentSuccess = successEvents.find(
          event => event.taskId === taskId
        )
        assert.ok(parentSuccess)
        assert.strictEqual(parentSuccess.partial, true)
        assert.strictEqual(parentSuccess.downloadedFileCount, 1)
        assert.strictEqual(parentSuccess.unavailableFileCount, 1)
      } finally {
        replication?.close()
        if (publisher) await publisher.stop().catch(() => {})
        if (downloader) await downloader.stop().catch(() => {})
        fs.rmSync(partialTmpDir, { recursive: true, force: true })
      }
    })

    it('relays collection files from downloaded seed nodes after the publisher stops', async () => {
      const relayTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-collection-relay-')
      )
      const engines = []
      const links = []

      try {
        const makeEngine = async name => {
          const nextEngine = new MostBoxEngine({
            dataPath: path.join(relayTmpDir, name),
            downloadTimeout: 7000,
          })
          await nextEngine.start()
          engines.push(nextEngine)
          return nextEngine
        }

        const publisher = await makeEngine('publisher')
        const partialSeed = await makeEngine('partial-seed')
        const partialLeecher = await makeEngine('partial-leecher')
        const fullSeed = await makeEngine('full-seed')
        const fullLeecher = await makeEngine('full-leecher')

        const publishResult = await publisher.publishCollection(
          [
            { path: 'RelayShow/S01E01.txt', content: Buffer.from('episode 1') },
            { path: 'RelayShow/S01E02.txt', content: Buffer.from('episode 2') },
          ],
          'RelayShow'
        )

        const partialSeedDownload = partialSeed.downloadFile(
          publishResult.link,
          null,
          {
            selectedPaths: ['S01E02.txt'],
            timeout: 7000,
          }
        )
        await sleep(100)
        links.push(publisher.replicateWith(partialSeed))
        await partialSeedDownload

        const fullSeedDownload = fullSeed.downloadFile(
          publishResult.link,
          null,
          {
            timeout: 7000,
          }
        )
        await sleep(100)
        links.push(publisher.replicateWith(fullSeed))
        await fullSeedDownload

        await publisher.stop()
        engines.splice(engines.indexOf(publisher), 1)

        const partialRelayDownload = partialLeecher.downloadFile(
          publishResult.link,
          null,
          {
            selectedPaths: ['S01E02.txt'],
            timeout: 7000,
          }
        )
        await sleep(100)
        links.push(partialSeed.replicateWith(partialLeecher))
        const partialRelayResult = await partialRelayDownload

        const fullRelayDownload = fullLeecher.downloadFile(
          publishResult.link,
          null,
          {
            timeout: 7000,
          }
        )
        await sleep(100)
        links.push(fullSeed.replicateWith(fullLeecher))
        const fullRelayResult = await fullRelayDownload

        assert.deepStrictEqual(
          partialRelayResult.files.map(file => file.path),
          ['S01E02.txt']
        )
        assert.deepStrictEqual(
          fullRelayResult.files.map(file => file.path),
          ['S01E01.txt', 'S01E02.txt']
        )

        const partialCollection = await partialLeecher.getCollection(
          publishResult.cid
        )
        assert.strictEqual(
          partialCollection.files.find(file => file.path === 'S01E01.txt')
            .localAvailable,
          false
        )
        assert.strictEqual(
          partialCollection.files.find(file => file.path === 'S01E02.txt')
            .localAvailable,
          true
        )

        const fullCollection = await fullLeecher.getCollection(
          publishResult.cid
        )
        assert.ok(
          fullCollection.files.every(file => file.localAvailable === true)
        )
      } finally {
        for (const link of links) link.close()
        await Promise.allSettled(engines.map(nextEngine => nextEngine.stop()))
        fs.rmSync(relayTmpDir, { recursive: true, force: true })
      }
    })
  })

  describe('listPublishedFiles()', () => {
    it('returns empty array initially', () => {
      const files = engine.listPublishedFiles()
      assert.ok(Array.isArray(files))
    })

    it('lists published files', async () => {
      const initialCount = engine.listPublishedFiles().length
      await engine.publishFile(Buffer.from('test'), 'listed.txt')

      const files = engine.listPublishedFiles()
      assert.strictEqual(files.length, initialCount + 1)
      const listed = files.find(file => file.fileName === 'listed.txt')
      assert.strictEqual(listed.source, 'published')
      assert.strictEqual(listed.joined, true)
      assert.strictEqual(typeof listed.peerCount, 'number')
    })

    it('keeps listing when one file availability probe fails', async () => {
      const listTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-list-availability-')
      )
      const dataPath = path.join(listTmpDir, 'data')
      let listEngine

      try {
        listEngine = new MostBoxEngine({
          dataPath,
          disableNetwork: true,
        })
        await listEngine.start()
        await listEngine.stop()
        listEngine = null

        fs.writeFileSync(
          path.join(dataPath, 'published-files.json'),
          JSON.stringify(
            {
              __local__: [
                {
                  fileName: 'broken.txt',
                  cid: 'not-a-cid',
                  driveName: 'drive-not-a-cid',
                  publishedAt: new Date().toISOString(),
                  starred: false,
                  ownerAddress: '',
                },
              ],
            },
            null,
            2
          )
        )

        listEngine = new MostBoxEngine({
          dataPath,
          disableNetwork: true,
        })
        await listEngine.start()

        const files = await listEngine.listPublishedFilesWithAvailability()
        assert.strictEqual(files.length, 1)
        assert.strictEqual(files[0].cid, 'not-a-cid')
        assert.strictEqual(files[0].localAvailable, false)
      } finally {
        if (listEngine) await listEngine.stop().catch(() => {})
        fs.rmSync(listTmpDir, { recursive: true, force: true })
      }
    })

    it('reuses one slow drive open across timed-out availability probes', async () => {
      const listTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-list-drive-timeout-')
      )
      const dataPath = path.join(listTmpDir, 'data')
      const cid = 'bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku'
      const originalReady = Hyperdrive.prototype.ready
      const openedDrives = new Set()
      let setupEngine
      let listEngine

      try {
        setupEngine = new MostBoxEngine({ dataPath, disableNetwork: true })
        await setupEngine.start()
        await setupEngine.stop()
        setupEngine = null

        fs.writeFileSync(
          path.join(dataPath, 'published-files.json'),
          JSON.stringify({
            __local__: [
              {
                fileName: 'slow-open.txt',
                cid,
                driveName: cidDriveName(
                  loadOrCreateNodeSeed(dataPath),
                  getCidInfo(cid).topic
                ),
                size: 0,
                publishedAt: new Date().toISOString(),
                starred: false,
              },
            ],
          })
        )

        listEngine = new MostBoxEngine({
          dataPath,
          disableNetwork: true,
          localContentProbeTimeout: 20,
        })
        await listEngine.start()

        Hyperdrive.prototype.ready = async function delayedReady() {
          openedDrives.add(this)
          await sleep(100)
          return originalReady.call(this)
        }

        const first = await listEngine.listPublishedFilesWithAvailability()
        const second = await listEngine.listPublishedFilesWithAvailability()

        assert.strictEqual(first[0].localAvailable, false)
        assert.strictEqual(second[0].localAvailable, false)
        await sleep(200)
        assert.strictEqual(openedDrives.size, 1)
      } finally {
        Hyperdrive.prototype.ready = originalReady
        if (setupEngine) await setupEngine.stop().catch(() => {})
        if (listEngine) await listEngine.stop().catch(() => {})
        fs.rmSync(listTmpDir, { recursive: true, force: true })
      }
    })
  })

  describe('toggleStarred()', () => {
    it('toggles starred status', async () => {
      const result = await engine.publishFile(Buffer.from('test'), 'toggle.txt')
      const cid = result.cid

      const first = engine.toggleStarred(cid)
      assert.strictEqual(first.starred, true)

      const second = engine.toggleStarred(cid)
      assert.strictEqual(second.starred, false)
    })

    it('throws for non-existent CID', () => {
      assert.throws(
        () => engine.toggleStarred('bafkreidontexist'),
        /File not found/
      )
    })
  })

  describe('moveFile()', () => {
    it('renames a file', async () => {
      const result = await engine.publishFile(
        Buffer.from('test'),
        'old-name.txt'
      )
      const cid = result.cid

      const moved = engine.moveFile(cid, 'new-name.txt')
      assert.strictEqual(moved.fileName, 'new-name.txt')
    })

    it('rejects moving a different CID onto an existing same-folder name', async () => {
      await engine.publishFile(Buffer.from('move conflict one'), 'move/a.txt')
      const second = await engine.publishFile(
        Buffer.from('move conflict two'),
        'move/b.txt'
      )

      assert.throws(
        () => engine.moveFile(second.cid, 'move/a.txt'),
        /已有同名文件/
      )
    })
  })

  describe('deletePublishedFile()', () => {
    it('permanently deletes file content and holding', async () => {
      const result = await engine.publishFile(
        Buffer.from('test'),
        'to-delete.txt'
      )
      const cid = result.cid

      await engine.deletePublishedFile(cid)

      const files = engine.listPublishedFiles()
      assert.ok(!files.some(f => f.cid === cid))
      assert.ok(!engine.listHoldings().some(f => f.cid === cid))
      await assert.rejects(engine.readFileRaw(cid), /File not found/)
    })

    it('does not resume deleted holdings after restart', async () => {
      const restartTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-delete-restart-')
      )
      const dataPath = path.join(restartTmpDir, 'data')
      let deleteEngine
      let restartedEngine

      try {
        deleteEngine = new MostBoxEngine({ dataPath, disableNetwork: true })
        await deleteEngine.start()
        const result = await deleteEngine.publishFile(
          Buffer.from('restart delete test'),
          'restart-delete.txt'
        )
        await deleteEngine.deletePublishedFile(result.cid)
        await deleteEngine.stop()
        deleteEngine = null

        restartedEngine = new MostBoxEngine({ dataPath, disableNetwork: true })
        await restartedEngine.start()

        assert.ok(
          !restartedEngine
            .listPublishedFiles()
            .some(file => file.cid === result.cid)
        )
        assert.ok(
          !restartedEngine
            .listHoldings()
            .some(holding => holding.cid === result.cid)
        )
        await assert.rejects(
          restartedEngine.readFileRaw(result.cid),
          /File not found/
        )
      } finally {
        if (deleteEngine) await deleteEngine.stop().catch(() => {})
        if (restartedEngine) await restartedEngine.stop().catch(() => {})
        fs.rmSync(restartTmpDir, { recursive: true, force: true })
      }
    })
  })

  describe('getStorageStats()', () => {
    it('returns storage statistics', async () => {
      const stats = await engine.getStorageStats()

      assert.strictEqual(typeof stats.total, 'number')
      assert.strictEqual(typeof stats.used, 'number')
      assert.strictEqual(typeof stats.free, 'number')
      assert.strictEqual(stats.used, stats.logicalUsedBytes)
      assert.strictEqual(typeof stats.physicalTotalBytes, 'number')
      assert.strictEqual(typeof stats.physicalFreeBytes, 'number')
      assert.strictEqual(typeof stats.fileCount, 'number')
    })
  })

  describe('downloadFile()', () => {
    it('returns alreadyExists for self-published content', async () => {
      const content = Buffer.from('self-download test')
      const publishResult = await engine.publishFile(content, 'self-dl.txt')

      const dlResult = await engine.downloadFile(publishResult.link)

      assert.strictEqual(dlResult.alreadyExists, true)
      assert.strictEqual(dlResult.fileName, 'self-dl.txt')
    })

    it('downloads bare most links using CID as the filename', async () => {
      const bareTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-bare-link-')
      )
      let publisher
      let downloader
      let replication

      try {
        publisher = new MostBoxEngine({
          dataPath: path.join(bareTmpDir, 'publisher'),
          downloadTimeout: 5000,
        })
        downloader = new MostBoxEngine({
          dataPath: path.join(bareTmpDir, 'downloader'),
          downloadTimeout: 5000,
        })
        await publisher.start()
        await downloader.start()

        const content = Buffer.from('bare most link download')
        const publishResult = await publisher.publishFile(content, 'source.txt')
        const download = downloader.downloadFile(`most://${publishResult.cid}`)

        await sleep(100)
        replication = publisher.replicateWith(downloader)
        const result = await download

        assert.strictEqual(result.fileName, publishResult.cid)
        assert.strictEqual(result.localAvailable, true)
        assert.strictEqual(result.savedPath, undefined)
        assert.strictEqual(
          fs.existsSync(
            path.join(bareTmpDir, 'downloader', 'downloads', publishResult.cid)
          ),
          false
        )
        const readResult = await downloader.readFileRaw(publishResult.cid)
        assert.deepStrictEqual(readResult.buffer, content)
      } finally {
        replication?.close()
        if (publisher) await publisher.stop().catch(() => {})
        if (downloader) await downloader.stop().catch(() => {})
        fs.rmSync(bareTmpDir, { recursive: true, force: true })
      }
    })

    it('uses CID content instead of the old metadata filename for existing downloads', async () => {
      const content = Buffer.from('existing CID with old chat metadata')
      const publishResult = await engine.publishFile(content, '#18.txt')
      const channelName = `cid-chat-${uid}`
      const chatFileName = `chat-file/${channelName}/#18.txt`
      const link = `most://${publishResult.cid}?filename=${encodeURIComponent(chatFileName)}`

      const result = await engine.downloadFile(link)

      assert.strictEqual(result.alreadyExists, true)
      assert.strictEqual(result.fileName, chatFileName)
      const readResult = await engine.readFileRaw(publishResult.cid, {
        public: true,
      })
      assert.strictEqual(readResult.buffer.toString('utf8'), content.toString())
    })

    it('does not treat metadata-only records as local content', async () => {
      const metadataTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-metadata-only-')
      )
      const dataPath = path.join(metadataTmpDir, 'data')
      const content = Buffer.from('metadata without local blocks')
      const { cid } = await calculateCid(content)
      const cidString = cid.toString()
      const { getCidInfo } = await import('../../src/core/cidTopic.js')
      const driveName = cidDriveName(
        loadOrCreateNodeSeed(dataPath),
        getCidInfo(cidString).topic
      )
      let metadataEngine

      try {
        metadataEngine = new MostBoxEngine({
          dataPath,
          disableNetwork: true,
          downloadTimeout: 100,
        })
        await metadataEngine.start()
        await metadataEngine.stop()
        metadataEngine = null

        fs.writeFileSync(
          path.join(dataPath, 'published-files.json'),
          JSON.stringify(
            {
              __local__: [
                {
                  fileName: '#18.txt',
                  cid: cidString,
                  driveName,
                  publishedAt: new Date().toISOString(),
                  starred: false,
                  ownerAddress: '',
                },
              ],
            },
            null,
            2
          )
        )

        metadataEngine = new MostBoxEngine({
          dataPath,
          disableNetwork: true,
          downloadTimeout: 100,
        })
        await metadataEngine.start()

        const listed = await metadataEngine.listPublishedFilesWithAvailability()
        assert.strictEqual(listed.length, 1)
        assert.strictEqual(listed[0].localAvailable, false)

        const availability = await metadataEngine.getLocalCidAvailability(
          `most://${cidString}?filename=${encodeURIComponent('chat-file/no-seed/#18.txt')}`
        )
        assert.strictEqual(availability, null)
      } finally {
        if (metadataEngine) await metadataEngine.stop().catch(() => {})
        fs.rmSync(metadataTmpDir, { recursive: true, force: true })
      }
    })

    it('repairs missing holding when an existing file is downloaded again', async () => {
      const repairTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-existing-repair-')
      )
      const dataPath = path.join(repairTmpDir, 'data')
      let publishedLink
      let publishedCid
      let repairEngine
      let firstEngine

      try {
        firstEngine = new MostBoxEngine({ dataPath })
        await firstEngine.start()
        const publishResult = await firstEngine.publishFile(
          Buffer.from('existing metadata repair'),
          'repair.txt'
        )
        publishedLink = publishResult.link
        publishedCid = publishResult.cid
        await firstEngine.stop()
        firstEngine = null

        fs.rmSync(path.join(dataPath, 'node-holdings.json'), { force: true })
        fs.rmSync(path.join(dataPath, 'node-holdings.json.bak'), {
          force: true,
        })

        repairEngine = new MostBoxEngine({ dataPath })
        await repairEngine.start()
        assert.ok(
          !repairEngine.listHoldings().some(item => item.cid === publishedCid)
        )

        const result = await repairEngine.downloadFile(publishedLink)

        assert.strictEqual(result.alreadyExists, true)
        const holding = repairEngine
          .listHoldings()
          .find(item => item.cid === publishedCid)
        assert.ok(holding)
        assert.strictEqual(holding.seedStatus, 'active')
      } finally {
        if (firstEngine) await firstEngine.stop().catch(() => {})
        if (repairEngine) await repairEngine.stop().catch(() => {})
        fs.rmSync(repairTmpDir, { recursive: true, force: true })
      }
    })

    it('rejects invalid most:// link', async () => {
      await assert.rejects(
        engine.downloadFile('most://invalid-cid'),
        /invalid_cid_format/
      )
    })

    it('rejects empty link', async () => {
      await assert.rejects(engine.downloadFile(''), /link_empty/)
    })

    it('rejects content when the recomputed CID does not exactly match the link CID', async () => {
      const mismatchTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-cid-mismatch-')
      )
      const attackerPath = path.join(mismatchTmpDir, 'attacker')
      const downloaderPath = path.join(mismatchTmpDir, 'downloader')
      const content = Buffer.from('same digest is not the same CID')
      const { cid: realCid } = await calculateCid(content)
      const fakeCid = CID.createV1(0x70, realCid.multihash).toString()
      let attacker
      let downloader
      let link

      try {
        await seedOwnDriveWithBytes(attackerPath, fakeCid, content)
        attacker = new MostBoxEngine({ dataPath: attackerPath })
        downloader = new MostBoxEngine({
          dataPath: downloaderPath,
          downloadTimeout: 5000,
        })
        await attacker.start()
        await downloader.start()
        await waitForSeedActive(attacker, fakeCid)

        link = attacker.replicateWith(downloader)
        await assert.rejects(
          downloader.downloadFile(
            `most://${fakeCid}?filename=mismatch.txt`,
            null,
            { timeout: 5000 }
          ),
          /File content CID mismatch/
        )
      } finally {
        link?.close()
        if (attacker) await attacker.stop().catch(() => {})
        if (downloader) await downloader.stop().catch(() => {})
        fs.rmSync(mismatchTmpDir, { recursive: true, force: true })
      }
    })
  })

  describe('node holdings and CID topic pull', () => {
    it('rejects holdings for non-v1 CID strings', async () => {
      await assert.rejects(
        engine.addHolding({
          cid: 'QmT5NvUtoM5nWFfrQdVrFtvGfKFmG7AHE8P34isapyhCxX',
          fileName: 'legacy.txt',
          size: 1,
        }),
        /CID v1 required/
      )
    })

    it('derives manual holding topic from the CID, ignoring the record', async () => {
      const content = Buffer.from('holding topic mismatch')
      const { cid } = await calculateCid(content)

      const holding = await engine.addHolding({
        cid: cid.toString(),
        fileName: 'bad-topic.txt',
        size: content.length,
        topic: '00'.repeat(32),
      })
      assert.strictEqual(holding.topic, getCidInfo(cid.toString()).topicHex)
    })

    it('normalizes manual holding driveName from the CID digest', async () => {
      const content = Buffer.from('holding drive name normalization')
      const { cid } = await calculateCid(content)
      const cidString = cid.toString()

      const holding = await engine.addHolding({
        cid: cidString,
        fileName: 'wrong-drive.txt',
        size: content.length,
        driveName: 'drive-not-from-cid',
      })

      assert.match(holding.driveName, /^cid-drive-[0-9a-f]{64}$/)
      assert.notStrictEqual(holding.driveName, 'drive-not-from-cid')
    })

    it('persists holdings and rejoins CID topics after restart', async () => {
      const holdingTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-holding-test-')
      )
      const dataPath = path.join(holdingTmpDir, 'data')
      let firstEngine
      let secondEngine

      try {
        firstEngine = new MostBoxEngine({ dataPath })
        await firstEngine.start()

        const publishResult = await firstEngine.publishFile(
          Buffer.from('holding restart test'),
          'holding.txt'
        )
        const holding = firstEngine
          .listHoldings()
          .find(item => item.cid === publishResult.cid)

        assert.ok(holding)
        assert.strictEqual(holding.size, 'holding restart test'.length)
        assert.match(holding.topic, /^[0-9a-f]{64}$/)
        assert.strictEqual(holding.joined, true)

        await firstEngine.stop()
        firstEngine = null

        secondEngine = new MostBoxEngine({ dataPath })
        const resumeEvents = []
        secondEngine.on('holding:resume', event => resumeEvents.push(event))
        await secondEngine.start()
        const queued = secondEngine
          .listHoldings()
          .find(item => item.cid === publishResult.cid)

        assert.ok(queued)
        assert.ok(['queued', 'joining', 'active'].includes(queued.seedStatus))

        const restored = await waitForHoldingStatus(
          secondEngine,
          publishResult.cid
        )

        assert.ok(restored)
        assert.strictEqual(restored.joined, true)
        assert.strictEqual(restored.topic, holding.topic)
        assert.ok(
          resumeEvents.some(
            event =>
              event.cid === publishResult.cid &&
              event.topic === holding.topic &&
              event.status === 'active'
          )
        )
      } finally {
        if (firstEngine) await firstEngine.stop().catch(() => {})
        if (secondEngine) await secondEngine.stop().catch(() => {})
        fs.rmSync(holdingTmpDir, { recursive: true, force: true })
      }
    })

    it('does not resume missing local content as an active seed', async () => {
      const missingTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-missing-holding-')
      )
      const dataPath = path.join(missingTmpDir, 'data')
      const content = Buffer.from('missing holding content')
      const { cid } = await calculateCid(content)
      const cidString = cid.toString()
      const { topic, topicHex } = getCidInfo(cidString)
      const driveName = cidDriveName(loadOrCreateNodeSeed(dataPath), topic)
      let setupEngine
      let missingEngine

      try {
        setupEngine = new MostBoxEngine({
          dataPath,
          disableNetwork: true,
          downloadTimeout: 100,
        })
        await setupEngine.start()
        await setupEngine.stop()
        setupEngine = null

        fs.writeFileSync(
          path.join(dataPath, 'node-holdings.json'),
          JSON.stringify(
            [
              {
                cid: cidString,
                fileName: 'missing.txt',
                size: content.length,
                topic: topicHex,
                driveName,
                source: 'published',
              },
            ],
            null,
            2
          )
        )

        missingEngine = new MostBoxEngine({
          dataPath,
          disableNetwork: true,
          downloadTimeout: 100,
        })
        const resumeEvents = []
        missingEngine.on('holding:resume', event => resumeEvents.push(event))
        await missingEngine.start()

        const missing = await waitForHoldingStatus(
          missingEngine,
          cidString,
          'error',
          1000
        )
        assert.strictEqual(missing.joined, false)
        assert.match(missing.seedError, /Local CID content missing/)
        assert.ok(
          resumeEvents.some(
            event =>
              event.cid === cidString &&
              event.status === 'error' &&
              event.code === 'LOCAL_CONTENT_MISSING'
          )
        )
      } finally {
        if (setupEngine) await setupEngine.stop().catch(() => {})
        if (missingEngine) await missingEngine.stop().catch(() => {})
        fs.rmSync(missingTmpDir, { recursive: true, force: true })
      }
    })

    it('does not report queued holdings as locally available before resume verifies them', async () => {
      const queuedTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-queued-holding-')
      )
      const dataPath = path.join(queuedTmpDir, 'data')
      let firstEngine
      let secondEngine
      const originalEntry = Hyperdrive.prototype.entry

      try {
        firstEngine = new MostBoxEngine({ dataPath })
        await firstEngine.start()
        const published = await firstEngine.publishFile(
          Buffer.from('queued local availability'),
          'queued.txt'
        )
        await firstEngine.stop()
        firstEngine = null

        Hyperdrive.prototype.entry = async function delayedEntry(...args) {
          if (String(args[0] || '') === `/${published.cid}`) {
            await sleep(200)
          }
          return originalEntry.apply(this, args)
        }

        secondEngine = new MostBoxEngine({ dataPath })
        await secondEngine.start()
        const listed = secondEngine
          .listPublishedFiles()
          .find(file => file.cid === published.cid)

        assert.ok(listed)
        assert.strictEqual(listed.seedStatus, 'queued')
        assert.strictEqual(listed.localAvailable, false)
      } finally {
        Hyperdrive.prototype.entry = originalEntry
        if (firstEngine) await firstEngine.stop().catch(() => {})
        if (secondEngine) await secondEngine.stop().catch(() => {})
        fs.rmSync(queuedTmpDir, { recursive: true, force: true })
      }
    })

    it('uses the shared download flow for an imported metadata-only file', async () => {
      const cacheTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-cache-check-')
      )
      const sourcePath = path.join(cacheTmpDir, 'source')
      const targetPath = path.join(cacheTmpDir, 'target')
      const cacheOwner = '0x3535353535353535353535353535353535353535'
      let sourceEngine
      let targetEngine

      try {
        sourceEngine = new MostBoxEngine({
          dataPath: sourcePath,
          disableNetwork: true,
        })
        targetEngine = new MostBoxEngine({
          dataPath: targetPath,
          disableNetwork: true,
        })
        await sourceEngine.start()
        await targetEngine.start()

        const published = await sourceEngine.publishFile(
          Buffer.from('cache check content'),
          'cache-check.txt',
          { ownerAddress: cacheOwner }
        )
        await targetEngine.importUserData(
          cacheOwner,
          sourceEngine.exportUserData(cacheOwner)
        )

        let delegated = false
        targetEngine.downloadFile = async (link, taskId, options) => {
          delegated = true
          assert.match(link, new RegExp(`^most://${published.cid}`))
          assert.strictEqual(taskId, undefined)
          assert.strictEqual(options.ownerAddress, cacheOwner)
          assert.strictEqual(options.timeout, 123)
          return { success: true }
        }

        await targetEngine.cacheFile(published.cid, {
          ownerAddress: cacheOwner,
          timeout: 123,
        })
        assert.strictEqual(delegated, true)
      } finally {
        if (sourceEngine) await sourceEngine.stop().catch(() => {})
        if (targetEngine) await targetEngine.stop().catch(() => {})
        fs.rmSync(cacheTmpDir, { recursive: true, force: true })
      }
    })

    it('pulls through local seed nodes in a three-node line after the uploader stops', async () => {
      const p2pTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'most-p2p-test-'))
      const engines = []
      const links = []

      try {
        const makeEngine = async name => {
          const dataPath = path.join(p2pTmpDir, name)
          const nextEngine = new MostBoxEngine({
            dataPath,
            downloadTimeout: 10000,
          })
          await nextEngine.start()
          engines.push(nextEngine)
          return nextEngine
        }

        const uploader = await makeEngine('uploader')
        const relaySeed = await makeEngine('relay-seed')
        const downloader = await makeEngine('downloader')

        const content = Buffer.alloc(1024 * 1024, 'a')
        const publishResult = await uploader.publishFile(content, 'seed.bin')
        const pullInput = {
          cid: publishResult.cid,
          fileName: publishResult.fileName,
          timeout: 10000,
        }

        const relayPull = relaySeed.pullByCid(pullInput)
        await sleep(100)
        links.push(uploader.replicateWith(relaySeed))
        const relayResult = await relayPull
        assert.strictEqual(relayResult.localAvailable, true)
        assertSameBytes(
          (await relaySeed.readFileRaw(publishResult.cid)).buffer,
          content
        )
        const uploaderServed = await waitForHoldingMetric(
          uploader,
          publishResult.cid,
          holding => holding.peerCount > 0 && Boolean(holding.lastServedAt),
          'peer count and last served time'
        )
        assert.ok(uploaderServed.totalServedBytes > 0)

        await uploader.stop()
        const uploaderIndex = engines.indexOf(uploader)
        engines.splice(uploaderIndex, 1)

        const downloadPull = downloader.pullByCid(pullInput)
        await sleep(100)
        links.push(relaySeed.replicateWith(downloader))
        const downloadResult = await downloadPull

        assert.strictEqual(downloadResult.localAvailable, true)
        assertSameBytes(
          (await downloader.readFileRaw(publishResult.cid)).buffer,
          content
        )
        assert.ok(
          relaySeed.listHoldings().some(h => h.cid === publishResult.cid)
        )
        assert.ok(
          downloader.listHoldings().some(h => h.cid === publishResult.cid)
        )
      } finally {
        for (const link of links) link.close()
        await Promise.allSettled(engines.map(nextEngine => nextEngine.stop()))
        fs.rmSync(p2pTmpDir, { recursive: true, force: true })
      }
    })

    it('skips a seed drive with wrong bytes and downloads from an honest seed', async () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'most-bad-peer-'))
      const engines = []
      const links = []

      try {
        const makeEngine = async name => {
          const nextEngine = new MostBoxEngine({
            dataPath: path.join(tmpDir, name),
            disableNetwork: true,
            downloadTimeout: 5000,
          })
          await nextEngine.start()
          engines.push(nextEngine)
          return nextEngine
        }

        const good = Buffer.alloc(256 * 1024, 'a')
        const seeder = await makeEngine('seeder')
        const { cid } = await seeder.publishFile(good, 'seed.bin')
        await seedOwnDriveWithBytes(
          path.join(tmpDir, 'bad-peer'),
          cid,
          Buffer.alloc(good.length, 'b')
        )
        const badPeer = await makeEngine('bad-peer')
        await waitForSeedActive(badPeer, cid)

        const downloader = await makeEngine('downloader')
        const pullInput = { cid, fileName: 'seed.bin', timeout: 5000 }

        const link = badPeer.replicateWith(downloader)
        await assert.rejects(downloader.pullByCid(pullInput), {
          name: 'IntegrityError',
        })
        link.close()
        assert.ok(!downloader.listHoldings().some(h => h.cid === cid))
        assert.strictEqual(
          await downloader.getLocalCidAvailability(`most://${cid}`),
          null
        )

        links.push(badPeer.replicateWith(downloader))
        links.push(seeder.replicateWith(downloader))
        const result = await downloader.pullByCid(pullInput)
        assert.strictEqual(result.localAvailable, true)
        assertSameBytes((await downloader.readFileRaw(cid)).buffer, good)
        assert.ok(downloader.listHoldings().some(h => h.cid === cid))
      } finally {
        for (const link of links) link.close()
        await Promise.allSettled(engines.map(nextEngine => nextEngine.stop()))
        fs.rmSync(tmpDir, { recursive: true, force: true })
      }
    })

    // F2: a peer whose /<cid> is shorter than the real file.
    it('rejects truncated bytes from a bad seed', async () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'most-truncated-'))
      const engines = []
      try {
        const makeEngine = async name => {
          const nextEngine = new MostBoxEngine({
            dataPath: path.join(tmpDir, name),
            disableNetwork: true,
            downloadTimeout: 5000,
          })
          await nextEngine.start()
          engines.push(nextEngine)
          return nextEngine
        }
        const good = Buffer.alloc(300 * 1024, 'a')
        const { cid } = await calculateCid(good).then(result => ({
          cid: result.cid.toString(),
        }))
        await seedOwnDriveWithBytes(
          path.join(tmpDir, 'bad-peer'),
          cid,
          good.subarray(0, 100 * 1024)
        )
        const badPeer = await makeEngine('bad-peer')
        await waitForSeedActive(badPeer, cid)
        const downloader = await makeEngine('downloader')
        const link = badPeer.replicateWith(downloader)
        try {
          await assert.rejects(
            downloader.pullByCid({ cid, fileName: 'seed.bin', timeout: 5000 }),
            { name: 'IntegrityError' }
          )
        } finally {
          link.close()
        }
        assert.ok(!downloader.listHoldings().some(h => h.cid === cid))
        assert.deepStrictEqual(
          fs
            .readdirSync(path.join(tmpDir, 'downloader'))
            .filter(name => name.startsWith('.download-tmp-')),
          []
        )
      } finally {
        await Promise.allSettled(engines.map(nextEngine => nextEngine.stop()))
        fs.rmSync(tmpDir, { recursive: true, force: true })
      }
    })

    // F2: a peer that declares a file larger than maxFileSizeBytes is refused
    // before any content is transferred, so its cost is bounded.
    it('refuses a bad seed that declares more than maxFileSizeBytes', async () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'most-oversize-'))
      const engines = []
      try {
        const good = Buffer.alloc(32 * 1024, 'a')
        const { cid } = await calculateCid(good).then(result => ({
          cid: result.cid.toString(),
        }))
        await seedOwnDriveWithBytes(
          path.join(tmpDir, 'bad-peer'),
          cid,
          Buffer.alloc(2 * 1024 * 1024, 'b')
        )
        const badPeer = new MostBoxEngine({
          dataPath: path.join(tmpDir, 'bad-peer'),
          disableNetwork: true,
        })
        await badPeer.start()
        engines.push(badPeer)
        await waitForSeedActive(badPeer, cid)
        const downloader = new MostBoxEngine({
          dataPath: path.join(tmpDir, 'downloader'),
          disableNetwork: true,
          downloadTimeout: 5000,
          maxFileSize: 64 * 1024,
        })
        await downloader.start()
        engines.push(downloader)
        let maxLoaded = 0
        downloader.on('download:progress', event => {
          maxLoaded = Math.max(maxLoaded, Number(event.loaded) || 0)
        })
        const link = badPeer.replicateWith(downloader)
        try {
          await assert.rejects(
            downloader.pullByCid({ cid, fileName: 'seed.bin', timeout: 5000 }),
            { name: 'FileSizeError' }
          )
        } finally {
          link.close()
        }
        assert.strictEqual(maxLoaded, 0)
        assert.ok(!downloader.listHoldings().some(h => h.cid === cid))
        assert.deepStrictEqual(
          fs
            .readdirSync(path.join(tmpDir, 'downloader'))
            .filter(name => name.startsWith('.download-tmp-')),
          []
        )
      } finally {
        await Promise.allSettled(engines.map(nextEngine => nextEngine.stop()))
        fs.rmSync(tmpDir, { recursive: true, force: true })
      }
    })

    it('downloads correct bytes when an honest and a bad seed are both connected', async () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'most-mixed-peers-'))
      const engines = []

      try {
        const makeEngine = async name => {
          const nextEngine = new MostBoxEngine({
            dataPath: path.join(tmpDir, name),
            disableNetwork: true,
            downloadTimeout: 5000,
          })
          await nextEngine.start()
          engines.push(nextEngine)
          return nextEngine
        }

        const good = Buffer.alloc(128 * 1024, 'a')
        const seeder = await makeEngine('seeder')
        const { cid } = await seeder.publishFile(good, 'seed.bin')
        await seedOwnDriveWithBytes(
          path.join(tmpDir, 'bad-peer'),
          cid,
          Buffer.alloc(good.length, 'b')
        )
        const badPeer = await makeEngine('bad-peer')
        await waitForSeedActive(badPeer, cid)

        for (let run = 0; run < 5; run += 1) {
          const downloader = await makeEngine(`downloader-${run}`)
          const runLinks =
            run % 2 === 0
              ? [
                  badPeer.replicateWith(downloader),
                  seeder.replicateWith(downloader),
                ]
              : [
                  seeder.replicateWith(downloader),
                  badPeer.replicateWith(downloader),
                ]
          try {
            await downloader.pullByCid({ cid, fileName: 'seed.bin' })
            assertSameBytes((await downloader.readFileRaw(cid)).buffer, good)
          } finally {
            for (const link of runLinks) link.close()
          }
        }
      } finally {
        await Promise.allSettled(engines.map(nextEngine => nextEngine.stop()))
        fs.rmSync(tmpDir, { recursive: true, force: true })
      }
    })

    // F2: a seed that sends too slowly is skipped like one with wrong bytes.
    it('skips a stalled seed and downloads from another seed', async () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'most-slow-peer-'))
      const engines = []
      const links = []
      const replicate = Corestore.prototype.replicate
      let throttleNext = false
      // Throttles what the next non-initiator store sends after its first
      // 16 KiB (handshake and metadata): 512 bytes per second, so a 64 KiB
      // block takes longer than the stall timeout.
      Corestore.prototype.replicate = function (isInitiator, ...rest) {
        const stream = replicate.call(this, isInitiator, ...rest)
        if (isInitiator || !throttleNext) return stream
        throttleNext = false
        const pipe = stream.pipe.bind(stream)
        stream.pipe = dest => {
          const slow = new PassThrough({ highWaterMark: 512 })
          const reader = Readable.from(
            (async function* () {
              let sent = 0
              for await (const chunk of pipe(new PassThrough())) {
                for (let i = 0; i < chunk.length; i += 512) {
                  yield chunk.subarray(i, i + 512)
                  sent += Math.min(512, chunk.length - i)
                  if (sent > 16 * 1024) {
                    await new Promise(resolve => setTimeout(resolve, 1000))
                  }
                }
              }
            })()
          )
          reader.on('error', () => {})
          reader.pipe(slow)
          return slow.pipe(dest)
        }
        return stream
      }

      try {
        const makeEngine = async name => {
          const nextEngine = new MostBoxEngine({
            dataPath: path.join(tmpDir, name),
            disableNetwork: true,
          })
          await nextEngine.start()
          engines.push(nextEngine)
          return nextEngine
        }

        const good = Buffer.alloc(256 * 1024).map((_, i) => i % 251)
        const slowSeed = await makeEngine('slow-seed')
        const { cid, link } = await slowSeed.publishFile(good, 'seed.bin')
        const seeder = await makeEngine('seeder')
        await seeder.publishFile(good, 'seed.bin')
        const downloader = await makeEngine('downloader')

        throttleNext = true
        links.push(downloader.replicateWith(slowSeed))
        const download = downloader.downloadFile(link, null, {
          timeout: 15000,
          streamReadTimeout: 1500,
        })
        // The honest seed connects only once the slow one is being read.
        await new Promise(resolve => {
          const onStatus = event => {
            if (event.status !== 'downloading') return
            downloader.off('download:status', onStatus)
            resolve()
          }
          downloader.on('download:status', onStatus)
        })
        links.push(downloader.replicateWith(seeder))

        const result = await download
        assert.strictEqual(result.cid, cid)
        assertSameBytes((await downloader.readFileRaw(cid)).buffer, good)
        assert.ok(downloader.listHoldings().some(h => h.cid === cid))
      } finally {
        Corestore.prototype.replicate = replicate
        for (const link of links) link.close()
        await Promise.allSettled(engines.map(nextEngine => nextEngine.stop()))
        fs.rmSync(tmpDir, { recursive: true, force: true })
      }
    })

    // A stall can be a connection that drops for a moment. With no other
    // seed online, the download must try the same seed again rather than
    // fail at the deadline (2026-12-18 real-network run, Mac → Windows).
    it('retries the only seed after it stalls once', async () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'most-stall-retry-'))
      const engines = []
      const links = []
      const replicate = Corestore.prototype.replicate
      let pauseNext = false
      // The next non-initiator store goes silent for 3 s once it has sent
      // 16 KiB (handshake and metadata), then sends the rest at full speed.
      Corestore.prototype.replicate = function (isInitiator, ...rest) {
        const stream = replicate.call(this, isInitiator, ...rest)
        if (isInitiator || !pauseNext) return stream
        pauseNext = false
        const pipe = stream.pipe.bind(stream)
        stream.pipe = dest => {
          const paused = new PassThrough()
          const reader = Readable.from(
            (async function* () {
              let sent = 0
              let waited = false
              for await (const chunk of pipe(new PassThrough())) {
                yield chunk
                sent += chunk.length
                if (!waited && sent > 16 * 1024) {
                  waited = true
                  await new Promise(resolve => setTimeout(resolve, 3000))
                }
              }
            })()
          )
          reader.on('error', () => {})
          reader.pipe(paused)
          return paused.pipe(dest)
        }
        return stream
      }

      try {
        const makeEngine = async name => {
          const nextEngine = new MostBoxEngine({
            dataPath: path.join(tmpDir, name),
            disableNetwork: true,
          })
          await nextEngine.start()
          engines.push(nextEngine)
          return nextEngine
        }

        const good = Buffer.alloc(256 * 1024).map((_, i) => i % 251)
        const seed = await makeEngine('seed')
        const { cid, link } = await seed.publishFile(good, 'seed.bin')
        const downloader = await makeEngine('downloader')
        const warnings = []
        const warn = console.warn
        console.warn = (...args) => {
          warnings.push(args.join(' '))
          warn(...args)
        }

        pauseNext = true
        links.push(downloader.replicateWith(seed))
        try {
          const result = await downloader.downloadFile(link, null, {
            timeout: 15000,
            streamReadTimeout: 1500,
          })
          assert.strictEqual(result.cid, cid)
        } finally {
          console.warn = warn
        }
        assertSameBytes((await downloader.readFileRaw(cid)).buffer, good)
        assert.ok(downloader.listHoldings().some(h => h.cid === cid))
        assert.ok(warnings.some(line => /stalled for .* \(1\)/.test(line)))
      } finally {
        Corestore.prototype.replicate = replicate
        for (const link of links) link.close()
        await Promise.allSettled(engines.map(nextEngine => nextEngine.stop()))
        fs.rmSync(tmpDir, { recursive: true, force: true })
      }
    })

    // Once the only seed has used up its stall retries, the download fails
    // with the stall after one more stall timeout instead of waiting out the
    // whole deadline (2026-12-19 real-network run: 4 stalls, then 4 more
    // minutes of waiting).
    it('fails soon after the only seed uses up its stall retries', async () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'most-stall-spent-'))
      const engines = []
      const links = []
      const replicate = Corestore.prototype.replicate
      let limit = false
      // Each connection of a non-initiator store goes silent once it has
      // sent 256 KiB, without closing: a transfer on it stalls.
      Corestore.prototype.replicate = function (isInitiator, ...rest) {
        const stream = replicate.call(this, isInitiator, ...rest)
        if (isInitiator || !limit) return stream
        const pipe = stream.pipe.bind(stream)
        stream.pipe = dest => {
          const limited = new PassThrough()
          const reader = Readable.from(
            (async function* () {
              let sent = 0
              for await (const chunk of pipe(new PassThrough())) {
                if (sent > 256 * 1024) await new Promise(() => {})
                yield chunk
                sent += chunk.length
              }
            })()
          )
          reader.on('error', () => {})
          reader.pipe(limited)
          return limited.pipe(dest)
        }
        return stream
      }

      try {
        const makeEngine = async name => {
          const nextEngine = new MostBoxEngine({
            dataPath: path.join(tmpDir, name),
            disableNetwork: true,
          })
          await nextEngine.start()
          engines.push(nextEngine)
          return nextEngine
        }

        const good = Buffer.alloc(8 * 1024 * 1024).map((_, i) => i % 251)
        const seed = await makeEngine('seed')
        const { cid, link } = await seed.publishFile(good, 'seed.bin')
        const downloader = await makeEngine('downloader')
        limit = true
        // The seed stays online: after each stall the silent connection is
        // replaced by a new one, as a reconnect would.
        let current = downloader.replicateWith(seed)
        links.push(current)
        const warnings = []
        let lastStallAt = 0
        const warn = console.warn
        console.warn = (...args) => {
          const line = args.join(' ')
          warnings.push(line)
          if (/stalled for/.test(line)) {
            lastStallAt = Date.now()
            current.close()
            current = downloader.replicateWith(seed)
            links.push(current)
          }
          warn(...args)
        }

        try {
          await assert.rejects(
            downloader.downloadFile(link, null, {
              timeout: 120000,
              streamReadTimeout: 1000,
            }),
            err => err.code === 'SOURCE_STALLED'
          )
        } finally {
          console.warn = warn
        }
        const afterLastStall = Date.now() - lastStallAt
        assert.ok(
          afterLastStall < 5000,
          `failed ${afterLastStall} ms after the last stall`
        )
        assert.ok(warnings.some(line => /stalled for .* \(4\)/.test(line)))
        assert.ok(!downloader.listHoldings().some(h => h.cid === cid))
      } finally {
        Corestore.prototype.replicate = replicate
        for (const link of links) link.close()
        await Promise.allSettled(engines.map(nextEngine => nextEngine.stop()))
        fs.rmSync(tmpDir, { recursive: true, force: true })
      }
    })

    // Skipping a source must release the capacity reserved for it, or every
    // bad seed shrinks the node's capacity by one file until restart.
    it('releases the capacity reserved for a skipped seed', async () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'most-skip-cap-'))
      const engines = []
      const links = []
      const good = Buffer.alloc(256 * 1024, 'a')

      try {
        const makeEngine = async (name, options = {}) => {
          const nextEngine = new MostBoxEngine({
            dataPath: path.join(tmpDir, name),
            disableNetwork: true,
            downloadTimeout: 5000,
            ...options,
          })
          await nextEngine.start()
          engines.push(nextEngine)
          return nextEngine
        }

        const seeder = await makeEngine('seeder')
        const { cid } = await seeder.publishFile(good, 'seed.bin')
        await seedOwnDriveWithBytes(
          path.join(tmpDir, 'bad-peer'),
          cid,
          Buffer.alloc(good.length, 'b')
        )
        const badPeer = await makeEngine('bad-peer')
        await waitForSeedActive(badPeer, cid)
        // Room for one copy of the file, not two.
        const downloader = await makeEngine('downloader', {
          capacityBytes: Math.floor(good.length * 1.5),
        })

        // The bad seed is found first; the honest one connects afterwards.
        links.push(badPeer.replicateWith(downloader))
        const download = downloader.pullByCid({ cid, fileName: 'seed.bin' })
        await new Promise(resolve => setTimeout(resolve, 300))
        links.push(seeder.replicateWith(downloader))
        await download
        assertSameBytes((await downloader.readFileRaw(cid)).buffer, good)
      } finally {
        for (const link of links) link.close()
        await Promise.allSettled(engines.map(nextEngine => nextEngine.stop()))
        fs.rmSync(tmpDir, { recursive: true, force: true })
      }
    })

    it('fails within timeout when a connected topic peer has no content', async () => {
      const timeoutTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-empty-topic-peer-')
      )
      const engines = []
      let replication

      try {
        const emptyPeer = new MostBoxEngine({
          dataPath: path.join(timeoutTmpDir, 'empty-peer'),
          disableNetwork: true,
        })
        const downloader = new MostBoxEngine({
          dataPath: path.join(timeoutTmpDir, 'downloader'),
          disableNetwork: true,
          downloadTimeout: 200,
        })
        await emptyPeer.start()
        await downloader.start()
        engines.push(emptyPeer, downloader)

        const { cid } = await calculateCid(Buffer.from('content not held by C'))
        const cidString = cid.toString()
        await emptyPeer.joinCidTopic(cidString)
        replication = emptyPeer.replicateWith(downloader)

        const startedAt = Date.now()
        await assert.rejects(
          downloader.downloadFile(`most://${cidString}`, null, {
            timeout: 200,
          }),
          err => err?.code === 'PEER_NOT_FOUND'
        )
        const elapsed = Date.now() - startedAt

        assert.ok(
          elapsed >= 150,
          `download failed too early after ${elapsed}ms`
        )
        assert.ok(elapsed < 1500, `download exceeded timeout: ${elapsed}ms`)
      } finally {
        replication?.close()
        await Promise.allSettled(engines.map(nextEngine => nextEngine.stop()))
        fs.rmSync(timeoutTmpDir, { recursive: true, force: true })
      }
    })
  })

  describe('cancelDownload()', () => {
    it('does not throw for unknown taskId', () => {
      assert.doesNotThrow(() => {
        engine.cancelDownload('non-existent-task-id')
      })
    })

    it('rejects an active peer wait when cancelled', async () => {
      const filePath = path.join(tmpDir, 'cancel-source.txt')
      fs.writeFileSync(filePath, 'cancel me while peers are missing')

      const { cid } = await calculateCid(filePath)
      const taskId = `cancel-${Date.now()}`
      const link = `most://${cid}?filename=cancel-source.txt`

      const download = engine.downloadFile(link, taskId, { timeout: 10000 })
      await sleep(100)
      engine.cancelDownload(taskId)

      await assert.rejects(download, /Download cancelled/)
    })

    it('cancels an active collection child download through the root task', async () => {
      const collectionTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-collection-cancel-')
      )
      const taskId = `collection-cancel-${Date.now()}`
      let publisher
      let downloader
      let replication

      try {
        publisher = new MostBoxEngine({
          dataPath: path.join(collectionTmpDir, 'publisher'),
          disableNetwork: true,
        })
        downloader = new MostBoxEngine({
          dataPath: path.join(collectionTmpDir, 'downloader'),
          disableNetwork: true,
          downloadTimeout: 10000,
        })
        await publisher.start()
        await downloader.start()

        const publishResult = await publisher.publishCollection(
          [
            {
              path: 'Missing/child.txt',
              content: Buffer.from('child has no seed'),
            },
          ],
          'Missing',
          { seedChildFiles: false }
        )
        replication = publisher.replicateWith(downloader)

        const childWait = waitForDownloadStatus(
          downloader,
          event =>
            event.taskId === taskId &&
            event.status === 'finding-peers' &&
            event.file === 'Missing/child.txt',
          5000
        )
        const download = downloader.downloadFile(publishResult.link, taskId, {
          timeout: 10000,
        })

        await childWait
        downloader.cancelDownload(taskId)
        await assert.rejects(download, /Download cancelled/)
      } finally {
        replication?.close()
        if (publisher) await publisher.stop().catch(() => {})
        if (downloader) await downloader.stop().catch(() => {})
        fs.rmSync(collectionTmpDir, { recursive: true, force: true })
      }
    })
  })

  it('keeps publisher content after a downloaded peer deletes its copy', async () => {
    const cleanupTmpDir = fs.mkdtempSync(
      path.join(os.tmpdir(), 'most-peer-delete-cleanup-')
    )
    const publisherOwner = '0x5555555555555555555555555555555555555555'
    const downloaderOwner = '0x6666666666666666666666666666666666666666'
    let publisher
    let downloader
    let replication

    try {
      publisher = new MostBoxEngine({
        dataPath: path.join(cleanupTmpDir, 'publisher'),
        disableNetwork: true,
        downloadTimeout: 5000,
      })
      downloader = new MostBoxEngine({
        dataPath: path.join(cleanupTmpDir, 'downloader'),
        disableNetwork: true,
        downloadTimeout: 5000,
      })
      await publisher.start()
      await downloader.start()

      const expectedContents = ['yueyue one', 'yueyue two']
      const publishedFiles = await Promise.all([
        publisher.publishFile(Buffer.from('yueyue one'), 'yueyue/one.txt', {
          ownerAddress: publisherOwner,
        }),
        publisher.publishFile(Buffer.from('yueyue two'), 'yueyue/two.txt', {
          ownerAddress: publisherOwner,
        }),
      ])
      replication = publisher.replicateWith(downloader)

      for (const file of publishedFiles) {
        await downloader.downloadFile(file.link, null, {
          ownerAddress: downloaderOwner,
          timeout: 5000,
        })
      }

      for (const file of publishedFiles) {
        await downloader.deletePublishedFile(file.cid, {
          ownerAddress: downloaderOwner,
        })
      }
      fs.rmSync(path.join(cleanupTmpDir, 'downloader', 'downloads', 'yueyue'), {
        recursive: true,
        force: true,
      })

      for (const [index, file] of publishedFiles.entries()) {
        const sourceContent = await publisher.readFileRaw(file.cid, {
          public: true,
        })
        assert.strictEqual(
          sourceContent.buffer.toString(),
          expectedContents[index]
        )
        assert.ok(
          publisher.listHoldings().some(holding => holding.cid === file.cid)
        )
        assert.ok(
          !downloader.listHoldings().some(holding => holding.cid === file.cid)
        )
      }

      const redownloaded = await downloader.downloadFile(
        publishedFiles[0].link,
        null,
        {
          ownerAddress: downloaderOwner,
          timeout: 5000,
        }
      )
      assert.strictEqual(redownloaded.fileName, 'yueyue/one.txt')
      assert.ok(
        downloader
          .listPublishedFiles({ ownerAddress: downloaderOwner })
          .some(file => file.cid === publishedFiles[0].cid)
      )
      assert.ok(
        downloader
          .listHoldings()
          .some(holding => holding.cid === publishedFiles[0].cid)
      )

      await downloader.clearUserData(downloaderOwner)
      const sourceContentAfterClear = await publisher.readFileRaw(
        publishedFiles[0].cid,
        { public: true }
      )
      assert.strictEqual(
        sourceContentAfterClear.buffer.toString(),
        'yueyue one'
      )
    } finally {
      replication?.close()
      if (publisher) await publisher.stop().catch(() => {})
      if (downloader) await downloader.stop().catch(() => {})
      fs.rmSync(cleanupTmpDir, { recursive: true, force: true })
    }
  })

  describe('readFileContent()', () => {
    it('throws for non-existent CID', async () => {
      await assert.rejects(
        engine.readFileContent('bafkreidontexist'),
        /File not found/
      )
    })
  })

  describe('readFileRaw()', () => {
    it('throws for non-existent CID', async () => {
      await assert.rejects(
        engine.readFileRaw('bafkreidontexist'),
        /File not found/
      )
    })

    it('reads published file content', async () => {
      const content = Buffer.from('readFileRaw test content')
      const result = await engine.publishFile(content, 'read-raw.txt')

      const readResult = await engine.readFileRaw(result.cid)

      assert.ok(readResult.buffer)
      assert.strictEqual(
        readResult.buffer.toString(),
        'readFileRaw test content'
      )
      assert.strictEqual(readResult.fileName, 'read-raw.txt')
      assert.strictEqual(readResult.totalSize, content.length)
    })

    it('reads file with public option bypassing owner check', async () => {
      const content = Buffer.from('public read test')
      const ownerAddr = '0x1234567890123456789012345678901234567890'
      const result = await engine.publishFile(content, 'public-read.txt', {
        ownerAddress: ownerAddr,
      })

      const readResult = await engine.readFileRaw(result.cid, { public: true })

      assert.strictEqual(readResult.buffer.toString(), 'public read test')
    })

    it('denies access to non-owner without public option', async () => {
      const content = Buffer.from('owner restricted content')
      const ownerAddr = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
      const otherAddr = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'
      const result = await engine.publishFile(content, 'owner-only.txt', {
        ownerAddress: ownerAddr,
      })

      await assert.rejects(
        engine.readFileRaw(result.cid, { ownerAddress: otherAddr }),
        /File not found/
      )
    })

    it('allows owner to read their own file', async () => {
      const content = Buffer.from('owner reads own file')
      const ownerAddr = '0xcccccccccccccccccccccccccccccccccccccccc'
      const result = await engine.publishFile(content, 'owner-read.txt', {
        ownerAddress: ownerAddr,
      })

      const readResult = await engine.readFileRaw(result.cid, {
        ownerAddress: ownerAddr,
      })

      assert.strictEqual(readResult.buffer.toString(), 'owner reads own file')
    })
  })

  describe('readFileContent()', () => {
    it('denies access to non-owner without public option', async () => {
      const content = Buffer.from('restricted content')
      const ownerAddr = '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee'
      const otherAddr = '0xffffffffffffffffffffffffffffffffffffffff'
      const result = await engine.publishFile(content, 'restricted.txt', {
        ownerAddress: ownerAddr,
      })

      await assert.rejects(
        engine.readFileContent(result.cid, { ownerAddress: otherAddr }),
        /File not found/
      )
    })
  })

  describe('storage capacity', () => {
    it('rejects publish when capacity exceeded', async () => {
      const capacityTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-capacity-test-')
      )
      const dataPath = path.join(capacityTmpDir, 'data')
      let capacityEngine

      try {
        capacityEngine = new MostBoxEngine({
          dataPath,
          capacityBytes: 100,
        })
        await capacityEngine.start()

        const largeContent = Buffer.alloc(200, 'x')
        await assert.rejects(
          capacityEngine.publishFile(largeContent, 'too-large.txt'),
          /Storage capacity exceeded/
        )
      } finally {
        if (capacityEngine) await capacityEngine.stop().catch(() => {})
        fs.rmSync(capacityTmpDir, { recursive: true, force: true })
      }
    })

    it('allows publish when within capacity', async () => {
      const capacityTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-capacity-ok-')
      )
      const dataPath = path.join(capacityTmpDir, 'data')
      let capacityEngine

      try {
        capacityEngine = new MostBoxEngine({
          dataPath,
          capacityBytes: 10000,
        })
        await capacityEngine.start()

        const smallContent = Buffer.from('small file')
        const result = await capacityEngine.publishFile(
          smallContent,
          'small.txt'
        )

        assert.ok(result.cid)
      } finally {
        if (capacityEngine) await capacityEngine.stop().catch(() => {})
        fs.rmSync(capacityTmpDir, { recursive: true, force: true })
      }
    })

    it('applies capacity updates without restarting the engine', async () => {
      const capacityTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-capacity-update-')
      )
      const dataPath = path.join(capacityTmpDir, 'data')
      let capacityEngine

      try {
        capacityEngine = new MostBoxEngine({
          dataPath,
          disableNetwork: true,
        })
        await capacityEngine.start()
        capacityEngine.setCapacityBytes(5)

        await assert.rejects(
          capacityEngine.publishFile(Buffer.alloc(10), 'updated-limit.txt'),
          error =>
            error.code === 'STORAGE_CAPACITY_ERROR' &&
            error.details?.reason === 'CONFIGURED_CAPACITY_EXCEEDED' &&
            error.details?.capacityBytes === 5
        )
      } finally {
        if (capacityEngine) await capacityEngine.stop().catch(() => {})
        fs.rmSync(capacityTmpDir, { recursive: true, force: true })
      }
    })

    it('releases reserved capacity after a publish write fails', async () => {
      const capacityTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-capacity-release-')
      )
      const dataPath = path.join(capacityTmpDir, 'data')
      const failedContent = Buffer.from('abcdefghij')
      const replacementContent = Buffer.from('0123456789')
      const { cid } = await calculateCid(failedContent)
      const originalCreateWriteStream = Hyperdrive.prototype.createWriteStream
      let capacityEngine

      try {
        capacityEngine = new MostBoxEngine({
          dataPath,
          capacityBytes: failedContent.length,
          disableNetwork: true,
        })
        await capacityEngine.start()

        Hyperdrive.prototype.createWriteStream = function failFirstWrite(
          name,
          options
        ) {
          if (name === `/${cid}`) {
            throw new Error('injected publish failure')
          }
          return originalCreateWriteStream.call(this, name, options)
        }

        await assert.rejects(
          capacityEngine.publishFile(failedContent, 'failed.txt'),
          /injected publish failure/
        )
        Hyperdrive.prototype.createWriteStream = originalCreateWriteStream

        const result = await capacityEngine.publishFile(
          replacementContent,
          'replacement.txt'
        )
        assert.ok(result.cid)
      } finally {
        Hyperdrive.prototype.createWriteStream = originalCreateWriteStream
        if (capacityEngine) await capacityEngine.stop().catch(() => {})
        fs.rmSync(capacityTmpDir, { recursive: true, force: true })
      }
    })

    it('rejects publish when the filesystem has insufficient free space', async () => {
      const capacityTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-physical-capacity-')
      )
      const dataPath = path.join(capacityTmpDir, 'data')
      let capacityEngine
      const originalStatfsSync = fs.statfsSync

      try {
        capacityEngine = new MostBoxEngine({
          dataPath,
          disableNetwork: true,
        })
        await capacityEngine.start()
        fs.statfsSync = () => ({
          bsize: 1n,
          blocks: 1000n,
          bfree: 5n,
          bavail: 5n,
        })

        await assert.rejects(
          capacityEngine.publishFile(Buffer.alloc(10), 'no-space.txt'),
          error =>
            error.code === 'STORAGE_CAPACITY_ERROR' &&
            error.details?.reason === 'INSUFFICIENT_DISK_SPACE' &&
            error.details?.requiredBytes === 10 &&
            error.details?.availableBytes === 5
        )
      } finally {
        fs.statfsSync = originalStatfsSync
        if (capacityEngine) await capacityEngine.stop().catch(() => {})
        fs.rmSync(capacityTmpDir, { recursive: true, force: true })
      }
    })

    it('enforces remote file size and same-volume download reservations', async () => {
      const capacityTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-download-capacity-')
      )
      const publisherPath = path.join(capacityTmpDir, 'publisher')
      const downloaderPath = path.join(capacityTmpDir, 'downloader')
      const content = Buffer.alloc(80, 'x')
      let publisher
      let downloader
      let replication
      const originalStatfsSync = fs.statfsSync

      try {
        publisher = new MostBoxEngine({
          dataPath: publisherPath,
          disableNetwork: true,
        })
        downloader = new MostBoxEngine({
          dataPath: downloaderPath,
          disableNetwork: true,
          maxFileSize: 40,
          downloadTimeout: 5000,
        })
        await publisher.start()
        await downloader.start()
        const published = await publisher.publishFile(content, 'remote.bin')
        replication = publisher.replicateWith(downloader)

        await assert.rejects(
          downloader.downloadFile(published.link, null, { timeout: 5000 }),
          error =>
            error.code === 'FILE_SIZE_ERROR' &&
            error.details?.sizeBytes === content.length &&
            error.details?.maxFileSizeBytes === 40
        )

        downloader.setMaxFileSize(1000)
        fs.statfsSync = () => ({
          bsize: 1n,
          blocks: 1000n,
          bfree: 120n,
          bavail: 120n,
        })
        await assert.rejects(
          downloader.downloadFile(published.link, null, { timeout: 5000 }),
          error =>
            error.code === 'STORAGE_CAPACITY_ERROR' &&
            error.details?.reason === 'INSUFFICIENT_DISK_SPACE' &&
            error.details?.requiredBytes === content.length * 2 &&
            error.details?.availableBytes === 120 &&
            error.details?.labels?.includes('hyperdrive') &&
            error.details?.labels?.includes('download-temp')
        )
      } finally {
        fs.statfsSync = originalStatfsSync
        replication?.close()
        if (publisher) await publisher.stop().catch(() => {})
        if (downloader) await downloader.stop().catch(() => {})
        fs.rmSync(capacityTmpDir, { recursive: true, force: true })
      }
    })

    it('releases reserved capacity after an active download is cancelled', async () => {
      const capacityTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-download-release-')
      )
      const publisherPath = path.join(capacityTmpDir, 'publisher')
      const downloaderPath = path.join(capacityTmpDir, 'downloader')
      const content = Buffer.alloc(80, 'x')
      const replacementContent = Buffer.alloc(80, 'y')
      const taskId = `capacity-cancel-${Date.now()}`
      const originalCreateReadStream = Hyperdrive.prototype.createReadStream
      const originalStatfsSync = fs.statfsSync
      let publisher
      let downloader
      let replication

      try {
        publisher = new MostBoxEngine({
          dataPath: publisherPath,
          disableNetwork: true,
        })
        downloader = new MostBoxEngine({
          dataPath: downloaderPath,
          disableNetwork: true,
          downloadTimeout: 5000,
        })
        await publisher.start()
        await downloader.start()
        const published = await publisher.publishFile(content, 'cancel.bin')
        replication = publisher.replicateWith(downloader)
        fs.statfsSync = () => ({
          bsize: 1n,
          blocks: 1000n,
          bfree: 200n,
          bavail: 200n,
        })

        Hyperdrive.prototype.createReadStream = function createSlowReadStream(
          name,
          options
        ) {
          if (name !== `/${published.cid}`) {
            return originalCreateReadStream.call(this, name, options)
          }
          let offset = 0
          return new Readable({
            read() {
              setTimeout(() => {
                if (this.destroyed) return
                if (offset >= content.length) {
                  this.push(null)
                  return
                }
                this.push(content.subarray(offset, offset + 1))
                offset += 1
              }, 25)
            },
          })
        }

        let markDownloadStarted
        const downloadStarted = new Promise(resolve => {
          markDownloadStarted = resolve
        })
        const handleStatus = event => {
          if (event.taskId === taskId && event.status === 'downloading') {
            markDownloadStarted()
          }
        }
        downloader.on('download:status', handleStatus)
        const download = downloader.downloadFile(published.link, taskId, {
          timeout: 5000,
        })
        await downloadStarted
        downloader.cancelDownload(taskId)
        await assert.rejects(download, /Download cancelled/)
        downloader.off('download:status', handleStatus)
        Hyperdrive.prototype.createReadStream = originalCreateReadStream

        const result = await downloader.publishFile(
          replacementContent,
          'replacement.bin'
        )
        assert.ok(result.cid)
      } finally {
        Hyperdrive.prototype.createReadStream = originalCreateReadStream
        fs.statfsSync = originalStatfsSync
        replication?.close()
        if (publisher) await publisher.stop().catch(() => {})
        if (downloader) await downloader.stop().catch(() => {})
        fs.rmSync(capacityTmpDir, { recursive: true, force: true })
      }
    })
  })

  describe('owner isolation', () => {
    const ownerA = '0x1111111111111111111111111111111111111111'
    const ownerB = '0x2222222222222222222222222222222222222222'
    let isoEngine
    let isoTmpDir

    before(async () => {
      isoTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'most-owner-iso-'))
      const dataPath = path.join(isoTmpDir, 'data')
      isoEngine = new MostBoxEngine({ dataPath })
      await isoEngine.start()
    })

    after(async () => {
      if (isoEngine) await isoEngine.stop().catch(() => {})
      fs.rmSync(isoTmpDir, { recursive: true, force: true })
    })

    it('listPublishedFiles filters by owner', async () => {
      await isoEngine.publishFile(Buffer.from('owner A file'), 'a-file.txt', {
        ownerAddress: ownerA,
      })
      await isoEngine.publishFile(Buffer.from('owner B file'), 'b-file.txt', {
        ownerAddress: ownerB,
      })

      const filesA = isoEngine.listPublishedFiles({ ownerAddress: ownerA })
      const filesB = isoEngine.listPublishedFiles({ ownerAddress: ownerB })

      assert.ok(filesA.some(f => f.fileName === 'a-file.txt'))
      assert.ok(!filesA.some(f => f.fileName === 'b-file.txt'))
      assert.ok(filesB.some(f => f.fileName === 'b-file.txt'))
      assert.ok(!filesB.some(f => f.fileName === 'a-file.txt'))
    })

    it('deletePublishedFile only affects owner files', async () => {
      const result = await isoEngine.publishFile(
        Buffer.from('delete isolation'),
        'del-iso.txt',
        { ownerAddress: ownerA }
      )

      await isoEngine.deletePublishedFile(result.cid, {
        ownerAddress: ownerB,
      })

      const filesA = isoEngine.listPublishedFiles({ ownerAddress: ownerA })
      assert.ok(filesA.some(f => f.cid === result.cid))

      const filesB = isoEngine.listPublishedFiles({ ownerAddress: ownerB })
      assert.ok(!filesB.some(f => f.cid === result.cid))
    })

    it('deletePublishedFile preserves content referenced by another owner', async () => {
      const content = Buffer.from('shared owner delete isolation')
      const resultA = await isoEngine.publishFile(content, 'shared-a.txt', {
        ownerAddress: ownerA,
      })
      const resultB = await isoEngine.publishFile(content, 'shared-b.txt', {
        ownerAddress: ownerB,
      })

      assert.strictEqual(resultA.cid, resultB.cid)
      await isoEngine.deletePublishedFile(resultA.cid, {
        ownerAddress: ownerA,
      })

      assert.ok(
        !isoEngine
          .listPublishedFiles({ ownerAddress: ownerA })
          .some(f => f.cid === resultA.cid)
      )
      assert.ok(
        isoEngine
          .listPublishedFiles({ ownerAddress: ownerB })
          .some(f => f.cid === resultA.cid)
      )
      assert.ok(isoEngine.listHoldings().some(f => f.cid === resultA.cid))
      const raw = await isoEngine.readFileRaw(resultA.cid, {
        ownerAddress: ownerB,
      })
      assert.strictEqual(raw.buffer.toString(), content.toString())
    })

    it('imports account file metadata without pulling file content automatically', async () => {
      const syncTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-user-import-')
      )
      const sourcePath = path.join(syncTmpDir, 'source')
      const targetPath = path.join(syncTmpDir, 'target')
      const syncOwnerSigner = Wallet.createRandom()
      const syncOwner = addressOf(syncOwnerSigner)
      let sourceEngine
      let targetEngine
      let replication

      try {
        sourceEngine = new MostBoxEngine({
          dataPath: sourcePath,
          disableNetwork: true,
        })
        targetEngine = new MostBoxEngine({
          dataPath: targetPath,
          disableNetwork: true,
        })
        await sourceEngine.start()
        await targetEngine.start()

        const published = await sourceEngine.publishFile(
          Buffer.from('imported directory only'),
          'imported-dir.txt',
          { ownerAddress: syncOwner }
        )
        const backup = sourceEngine.exportUserData(syncOwner)
        const importResult = await targetEngine.importUserData(
          syncOwner,
          backup
        )
        assert.strictEqual(importResult.filesAdded, 1)

        const imported = targetEngine
          .listPublishedFiles({ ownerAddress: syncOwner })
          .find(file => file.cid === published.cid)
        assert.ok(imported)
        assert.strictEqual(imported.fileName, 'imported-dir.txt')
        assert.strictEqual(imported.localAvailable, false)
        assert.ok(
          !targetEngine.listHoldings().some(item => item.cid === published.cid)
        )

        replication = sourceEngine.replicateWith(targetEngine)
        await targetEngine.cacheFile(published.cid, {
          ownerAddress: syncOwner,
          timeout: 5000,
        })
        assert.ok(
          targetEngine.listHoldings().some(item => item.cid === published.cid)
        )
      } finally {
        replication?.close()
        if (sourceEngine) await sourceEngine.stop().catch(() => {})
        if (targetEngine) await targetEngine.stop().catch(() => {})
        fs.rmSync(syncTmpDir, { recursive: true, force: true })
      }
    })

    it('preserves collection metadata in account backup imports', async () => {
      const syncTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-user-collection-import-')
      )
      const sourcePath = path.join(syncTmpDir, 'source')
      const targetPath = path.join(syncTmpDir, 'target')
      const syncOwnerSigner = Wallet.createRandom()
      const syncOwner = addressOf(syncOwnerSigner)
      let sourceEngine
      let targetEngine

      try {
        sourceEngine = new MostBoxEngine({
          dataPath: sourcePath,
          disableNetwork: true,
        })
        targetEngine = new MostBoxEngine({
          dataPath: targetPath,
          disableNetwork: true,
        })
        await sourceEngine.start()
        await targetEngine.start()

        const collection = await sourceEngine.publishCollection(
          [
            {
              path: 'Backup/one.txt',
              content: Buffer.from('backup collection one'),
            },
            {
              path: 'Backup/two.txt',
              content: Buffer.from('backup collection two'),
            },
          ],
          'Backup',
          { ownerAddress: syncOwner }
        )
        const backup = sourceEngine.exportUserData(syncOwner)
        const backupFile = backup.files.find(
          file => file.cid === collection.cid
        )
        assert.strictEqual(backupFile.kind, 'collection')
        assert.strictEqual(backupFile.fileCount, 2)

        const importResult = await targetEngine.importUserData(
          syncOwner,
          backup
        )
        assert.strictEqual(importResult.filesAdded, 1)

        const imported = targetEngine
          .listPublishedFiles({ ownerAddress: syncOwner })
          .find(file => file.cid === collection.cid)
        assert.strictEqual(imported.kind, 'collection')
        assert.strictEqual(imported.fileCount, 2)
        assert.strictEqual(imported.localAvailable, false)

        await sourceEngine.deletePublishedFile(collection.cid, {
          ownerAddress: syncOwner,
        })
        const deletedBackup = sourceEngine.exportUserData(syncOwner)
        assert.strictEqual(deletedBackup.trashFiles, undefined)
        assert.ok(
          !deletedBackup.files.some(file => file.cid === collection.cid)
        )

        await targetEngine.clearUserData(syncOwner)
        const legacyImportResult = await targetEngine.importUserData(
          syncOwner,
          {
            ...deletedBackup,
            files: [],
            trashFiles: [backupFile],
          }
        )
        assert.strictEqual(legacyImportResult.filesAdded, 0)
        assert.ok(
          !targetEngine
            .listPublishedFiles({ ownerAddress: syncOwner })
            .some(file => file.cid === collection.cid)
        )
        assert.strictEqual('trashFilesUpdated' in legacyImportResult, false)
      } finally {
        if (sourceEngine) await sourceEngine.stop().catch(() => {})
        if (targetEngine) await targetEngine.stop().catch(() => {})
        fs.rmSync(syncTmpDir, { recursive: true, force: true })
      }
    })

    it('imports account profile metadata without overwriting newer local profile', async () => {
      const syncTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-user-profile-import-')
      )
      const sourcePath = path.join(syncTmpDir, 'source')
      const targetPath = path.join(syncTmpDir, 'target')
      const syncOwnerSigner = Wallet.createRandom()
      const syncOwner = addressOf(syncOwnerSigner)
      let sourceEngine
      let targetEngine

      try {
        sourceEngine = new MostBoxEngine({
          dataPath: sourcePath,
          disableNetwork: true,
        })
        targetEngine = new MostBoxEngine({
          dataPath: targetPath,
          disableNetwork: true,
        })
        await sourceEngine.start()
        await targetEngine.start()

        sourceEngine.saveUserProfile(syncOwner, {
          displayName: 'Backup Name',
          avatar: 'old.png',
          tag: { 'zh-CN': '备份标签', en: 'Backup tag' },
          updatedAt: 1000,
        })
        await targetEngine.importUserData(
          syncOwner,
          sourceEngine.exportUserData(syncOwner)
        )

        assert.strictEqual(
          targetEngine.getUserProfile(syncOwner).displayName,
          'Backup Name'
        )
        assert.strictEqual(
          targetEngine.getUserProfile(syncOwner).avatar,
          'old.png'
        )
        assert.deepStrictEqual(targetEngine.getUserProfile(syncOwner).tag, {
          'zh-CN': '备份标签',
          en: 'Backup tag',
        })

        sourceEngine.saveUserProfile(syncOwner, {
          displayName: 'Fresh Name',
          avatar: '/avatars/default/panda.svg',
          tag: { 'zh-CN': '新标签', en: 'Fresh tag' },
          updatedAt: 2000,
        })
        await targetEngine.importUserData(
          syncOwner,
          sourceEngine.exportUserData(syncOwner)
        )
        const freshProfile = targetEngine.getUserProfile(syncOwner)
        assert.strictEqual(freshProfile.displayName, 'Fresh Name')
        assert.strictEqual(freshProfile.avatar, '/avatars/default/panda.svg')
        assert.deepStrictEqual(freshProfile.tag, {
          'zh-CN': '新标签',
          en: 'Fresh tag',
        })

        targetEngine.saveUserProfile(syncOwner, {
          displayName: 'Newest Local',
          avatar: 'newest.png',
          tag: { default: 'Newest local tag' },
          updatedAt: 3000,
        })
        sourceEngine.saveUserProfile(syncOwner, {
          displayName: 'Stale Remote',
          avatar: 'stale.png',
          tag: { default: 'Stale remote tag' },
          updatedAt: 2500,
        })
        await targetEngine.importUserData(
          syncOwner,
          sourceEngine.exportUserData(syncOwner)
        )
        assert.strictEqual(
          targetEngine.getUserProfile(syncOwner).displayName,
          'Newest Local'
        )
        assert.strictEqual(
          targetEngine.getUserProfile(syncOwner).avatar,
          'newest.png'
        )
        assert.deepStrictEqual(targetEngine.getUserProfile(syncOwner).tag, {
          default: 'Newest local tag',
        })
      } finally {
        if (sourceEngine) await sourceEngine.stop().catch(() => {})
        if (targetEngine) await targetEngine.stop().catch(() => {})
        fs.rmSync(syncTmpDir, { recursive: true, force: true })
      }
    })

    it('imports channel metadata and opens the channel runtime', async () => {
      const syncTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-user-import-channel-')
      )
      const sourcePath = path.join(syncTmpDir, 'source')
      const targetPath = path.join(syncTmpDir, 'target')
      const syncOwnerSigner = Wallet.createRandom()
      const syncOwner = addressOf(syncOwnerSigner)
      const channelName = `sync-${uid}`
      let sourceEngine
      let targetEngine

      try {
        sourceEngine = new MostBoxEngine({
          dataPath: sourcePath,
          disableNetwork: true,
        })
        targetEngine = new MostBoxEngine({
          dataPath: targetPath,
          disableNetwork: true,
        })
        await sourceEngine.start()
        await targetEngine.start()

        const created = await sourceEngine.createChannel(
          channelName,
          'personal',
          {
            ownerAddress: syncOwner,
            displayName: 'Sync Owner',
          }
        )
        sourceEngine.setChannelRemark(created.channelKey, '同步频道', {
          ownerAddress: syncOwner,
        })
        const importResult = await targetEngine.importUserData(
          syncOwner,
          sourceEngine.exportUserData(syncOwner)
        )
        assert.strictEqual(importResult.channelsAdded, 1)

        const syncedChannel = targetEngine
          .listChannels({ ownerAddress: syncOwner })
          .find(channel => channel.channelKey === created.channelKey)
        assert.ok(syncedChannel)
        assert.strictEqual(syncedChannel.remark, '同步频道')
        await sendTestMessage(
          targetEngine,
          syncedChannel.channelKey,
          'from synced channel',
          {
            signer: syncOwnerSigner,
            authorName: 'Sync Owner',
            ownerAddress: syncOwner,
          }
        )
        const messages = await targetEngine.getChannelMessages(
          syncedChannel.channelKey,
          { ownerAddress: syncOwner }
        )
        assert.ok(
          messages.some(message => message.content === 'from synced channel')
        )
      } finally {
        if (sourceEngine) await sourceEngine.stop().catch(() => {})
        if (targetEngine) await targetEngine.stop().catch(() => {})
        fs.rmSync(syncTmpDir, { recursive: true, force: true })
      }
    })

    it('opens imported writer cores without restarting the target', async () => {
      const syncTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-user-import-writer-core-')
      )
      const sourcePath = path.join(syncTmpDir, 'source')
      const targetPath = path.join(syncTmpDir, 'target')
      const syncOwnerSigner = Wallet.createRandom()
      const syncOwner = addressOf(syncOwnerSigner)
      const channelName = `sync-writer-${uid}`
      let sourceEngine
      let targetEngine
      let replication

      try {
        sourceEngine = new MostBoxEngine({
          dataPath: sourcePath,
          disableNetwork: true,
        })
        targetEngine = new MostBoxEngine({
          dataPath: targetPath,
          disableNetwork: true,
        })
        await sourceEngine.start()
        await targetEngine.start()

        await targetEngine.createChannel(channelName, 'personal', {
          ownerAddress: syncOwner,
        })
        const sourceChannel = await sourceEngine.createChannel(
          channelName,
          'personal',
          { ownerAddress: syncOwner }
        )
        await sendTestMessage(
          sourceEngine,
          sourceChannel.channelKey,
          'from imported writer',
          {
            signer: syncOwnerSigner,
            authorName: 'Backup Writer',
            ownerAddress: syncOwner,
          }
        )

        const backup = sourceEngine.exportUserData(syncOwner)
        const backupChannel = backup.channels.find(
          channel => channel.channelKey === sourceChannel.channelKey
        )
        assert.ok(backupChannel)
        backupChannel.updatedAt = Date.now() + 1000

        const importResult = await targetEngine.importUserData(
          syncOwner,
          backup
        )
        assert.strictEqual(importResult.channelsUpdated, 1)
        assert.ok(
          targetEngine
            .listChannels({ ownerAddress: syncOwner })
            .find(channel => channel.channelKey === sourceChannel.channelKey)
            .writerCoreKeys.includes(sourceChannel.localWriterCoreKey)
        )

        replication = sourceEngine.replicateWith(targetEngine)
        await waitForChannelMessage(
          targetEngine,
          sourceChannel.channelKey,
          'from imported writer'
        )
      } finally {
        replication?.close()
        if (sourceEngine) await sourceEngine.stop().catch(() => {})
        if (targetEngine) await targetEngine.stop().catch(() => {})
        fs.rmSync(syncTmpDir, { recursive: true, force: true })
      }
    })
  })

  describe('listPublishedFiles() starred filter', () => {
    it('filters by starred status', async () => {
      const starTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'most-star-'))
      const dataPath = path.join(starTmpDir, 'data')
      let starEngine

      try {
        starEngine = new MostBoxEngine({ dataPath })
        await starEngine.start()

        const r1 = await starEngine.publishFile(Buffer.from('star1'), 's1.txt')
        const r2 = await starEngine.publishFile(Buffer.from('star2'), 's2.txt')
        await starEngine.publishFile(Buffer.from('nostar'), 'ns.txt')

        starEngine.toggleStarred(r1.cid)
        starEngine.toggleStarred(r2.cid)

        const starred = starEngine.listPublishedFiles({ starred: true })
        const all = starEngine.listPublishedFiles()

        assert.strictEqual(starred.length, 2)
        assert.ok(starred.every(f => f.starred === true))
        assert.strictEqual(all.length, 3)
      } finally {
        if (starEngine) await starEngine.stop().catch(() => {})
        fs.rmSync(starTmpDir, { recursive: true, force: true })
      }
    })
  })

  describe('addHolding() happy path', () => {
    it('adds a holding and joins CID topic', async () => {
      const holdingTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-add-holding-')
      )
      const dataPath = path.join(holdingTmpDir, 'data')
      let holdingEngine

      try {
        holdingEngine = new MostBoxEngine({ dataPath })
        await holdingEngine.start()

        const content = Buffer.from('addHolding test content')
        const { cid } = await calculateCid(content)

        await holdingEngine.addHolding({
          cid: cid.toString(),
          fileName: 'manual-holding.txt',
          size: content.length,
        })

        const holdings = holdingEngine.listHoldings()
        const holding = holdings.find(h => h.cid === cid.toString())

        assert.ok(holding)
        assert.strictEqual(holding.fileName, 'manual-holding.txt')
        assert.strictEqual(holding.size, content.length)
        assert.strictEqual(holding.source, 'manual')
        assert.match(holding.topic, /^[0-9a-f]{64}$/)
      } finally {
        if (holdingEngine) await holdingEngine.stop().catch(() => {})
        fs.rmSync(holdingTmpDir, { recursive: true, force: true })
      }
    })
  })

  describe('renameFolder()', () => {
    it('returns empty files array when no matching files', () => {
      const result = engine.renameFolder('nonexistent', 'new-name')
      assert.deepStrictEqual(result.files, [])
    })

    it('rejects folder rename when it would create a same-folder duplicate', async () => {
      await engine.publishFile(
        Buffer.from('folder rename conflict one'),
        'rename-src/a.txt'
      )
      await engine.publishFile(
        Buffer.from('folder rename conflict two'),
        'rename-target/a.txt'
      )

      assert.throws(
        () => engine.renameFolder('rename-src', 'rename-target'),
        /已有同名文件/
      )
    })
  })

  describe('error handling', () => {
    it('throws EngineNotInitializedError before start', async () => {
      const newEngine = new MostBoxEngine({
        dataPath: path.join(tmpDir, 'unstarted'),
      })

      assert.throws(() => newEngine.getNodeId(), /Engine not initialized/)
    })

    it('throws when creating engine without dataPath', () => {
      assert.throws(() => new MostBoxEngine({}), /dataPath is required/)
    })
  })

  describe('createChannel()', () => {
    it('creates a channel with valid name', async () => {
      const result = await engine.createChannel(`test-${uid}`)
      assert.strictEqual(result.name, `test-${uid}`)
      assert.ok(result.key)
      // v2: the internal key is the public channel ID derived from the handle.
      assert.strictEqual(
        result.channelKey,
        resolveChannelHandle(`test-${uid}`).channelKey
      )
      assert.match(result.channelKey, /^[0-9a-f]{64}$/)
      assert.strictEqual(result.public, true)
    })

    it('uses one canonical channel identity regardless of input case', async () => {
      const upper = await engine.createChannel(`Case-${uid}`)
      const lower = await engine.createChannel(`case-${uid}`)

      assert.strictEqual(upper.channelId, `case-${uid}`)
      assert.strictEqual(upper.channelKey, lower.channelKey)
    })

    it('creates a channel with type', async () => {
      const result = await engine.createChannel(`group-${uid}`, 'group')
      assert.strictEqual(result.name, `group-${uid}`)
      assert.ok(result.key)
    })

    it('returns existing channel if already created', async () => {
      const first = await engine.createChannel(`dup-${uid}`)
      const second = await engine.createChannel(`dup-${uid}`)
      assert.strictEqual(first.key, second.key)
    })

    it('rejects invalid channel names', async () => {
      for (const name of ['', '-room', 'room-', 'ab--cd', 'has_underscore']) {
        await assert.rejects(engine.createChannel(name), /频道凭证或名称无效/)
      }
    })

    it('rejects channel names with invalid characters', async () => {
      await assert.rejects(
        engine.createChannel('invalid name!'),
        /频道凭证或名称无效/
      )
    })

    it('does not let channel types bypass reserved dotted names', async () => {
      const removedType = ['ga', 'me'].join('')
      const dottedName = [removedType, 'legacy', uid].join('.')

      await assert.rejects(
        engine.createChannel(dottedName, removedType),
        /频道凭证或名称无效/
      )
    })

    it('rejects channel names that are too long', async () => {
      await assert.rejects(
        engine.createChannel('a'.repeat(64)),
        /频道凭证或名称无效/
      )
    })
  })

  describe('listChannels()', () => {
    it('returns empty array initially', () => {
      const channels = engine.listChannels()
      assert.ok(Array.isArray(channels))
    })

    it('lists created channels', async () => {
      await engine.createChannel(`list-${uid}`)
      const channels = engine.listChannels()
      assert.ok(channels.some(c => c.name === `list-${uid}`))
      assert.strictEqual(typeof channels[0].peerCount, 'number')
    })
  })

  describe('sendMessage() and getChannelMessages()', () => {
    let msgEngine
    let msgTmpDir
    const uid = Math.random().toString(36).slice(2, 8)

    before(async () => {
      msgTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'most-msg-test-'))
      const dataPath = path.join(msgTmpDir, 'data')
      fs.mkdirSync(dataPath, { recursive: true })
      msgEngine = new MostBoxEngine({ dataPath })
      await msgEngine.start()
    })

    after(async () => {
      if (msgEngine) {
        await msgEngine.stop().catch(() => {})
      }
      fs.rmSync(msgTmpDir, { recursive: true, force: true })
    })

    it('sends and retrieves messages', async () => {
      const ch = `msg-${uid}`
      await msgEngine.createChannel(ch)
      const msg = await sendTestMessage(msgEngine, ch, 'Hello World')
      assert.strictEqual(msg.content, 'Hello World')
      assert.strictEqual(msg.type, 'message')
      assert.ok(msg.timestamp)

      const messages = await msgEngine.getChannelMessages(ch)
      assert.ok(Array.isArray(messages))
      assert.strictEqual(messages.length, 1)
      assert.strictEqual(messages[0].content, 'Hello World')
    })

    it('persists message author profile snapshots', async () => {
      const ch = `avatar-msg-${uid}`
      const signer = Wallet.createRandom()
      const author = addressOf(signer)
      await msgEngine.createChannel(ch, 'personal', {
        ownerAddress: author,
        displayName: 'Avatar Sender',
        avatar: 'old.png',
      })
      const msg = await sendTestMessage(msgEngine, ch, 'Hello Avatar', {
        signer,
        ownerAddress: author,
        authorName: 'Avatar Sender',
        avatar: 'data:image/png;base64,msg-avatar',
      })
      assert.strictEqual(msg.avatar, 'data:image/png;base64,msg-avatar')

      const messages = await msgEngine.getChannelMessages(ch, {
        ownerAddress: author,
      })
      const message = messages.find(item => item.content === 'Hello Avatar')
      assert.strictEqual(message.authorName, 'Avatar Sender')
      assert.strictEqual(message.avatar, 'data:image/png;base64,msg-avatar')

      await msgEngine.createChannel(ch, 'personal', {
        ownerAddress: author,
        displayName: 'Fresh Sender',
        avatar: '/avatars/default/mint.svg',
      })
      const refreshed = await msgEngine.getChannelMessages(ch, {
        ownerAddress: author,
      })
      const refreshedMessage = refreshed.find(
        item => item.content === 'Hello Avatar'
      )
      assert.strictEqual(refreshedMessage.authorName, 'Avatar Sender')
      assert.strictEqual(
        refreshedMessage.avatar,
        'data:image/png;base64,msg-avatar'
      )

      await msgEngine.createChannel(ch, 'personal', {
        ownerAddress: author,
        displayName: 'No Avatar Sender',
        avatar: '',
      })
      const cleared = await msgEngine.getChannelMessages(ch, {
        ownerAddress: author,
      })
      const clearedMessage = cleared.find(
        item => item.content === 'Hello Avatar'
      )
      assert.strictEqual(clearedMessage.authorName, 'Avatar Sender')
      assert.strictEqual(
        clearedMessage.avatar,
        'data:image/png;base64,msg-avatar'
      )
    })

    it('syncs member tags through profile events without showing control messages', async () => {
      const ch = `tag-msg-${uid}`
      const signer = Wallet.createRandom()
      const author = addressOf(signer)
      const profileEvent = 'channel.member.profile.updated'
      await msgEngine.createChannel(ch, 'personal', {
        ownerAddress: author,
        displayName: 'Tagged Sender',
        tag: {
          'zh-CN': '有人@我',
          en: 'Mentioned',
        },
      })

      let profiles = msgEngine.getChannelMemberProfiles(ch, {
        ownerAddress: author,
      })
      assert.deepStrictEqual(profiles[0].tag, {
        'zh-CN': '有人@我',
        en: 'Mentioned',
      })

      const msg = await sendTestMessage(msgEngine, ch, 'hello with tag', {
        signer,
        ownerAddress: author,
        authorName: 'Tagged Sender',
        authorTag: { 'zh-CN': '有人@我', en: 'Mentioned' },
      })
      assert.deepStrictEqual(msg.authorTag, {
        'zh-CN': '有人@我',
        en: 'Mentioned',
      })

      const messages = await msgEngine.getChannelMessages(ch, {
        ownerAddress: author,
      })
      assert.ok(messages.some(item => item.content === 'hello with tag'))
      assert.ok(messages.every(item => item.content !== profileEvent))

      const cleared = await updateTestProfile(msgEngine, ch, {
        signer,
        ownerAddress: author,
        displayName: 'Tagged Sender',
        tag: null,
      })
      assert.strictEqual(cleared.member.tag, null)
      profiles = msgEngine.getChannelMemberProfiles(ch, {
        ownerAddress: author,
      })
      assert.strictEqual(profiles[0].tag, null)
      const clearedAt = profiles[0].profileUpdatedAt
      assert.ok(clearedAt)
      const history = await msgEngine.getChannelMessages(ch, {
        ownerAddress: author,
      })
      assert.ok(history.every(item => item.content !== profileEvent))

      // An older signed profile does not win (newest createdAt wins).
      await updateTestProfile(msgEngine, ch, {
        signer,
        ownerAddress: author,
        displayName: 'Stale Sender',
        tag: { default: 'stale' },
        createdAt: clearedAt - 1000,
      })
      // A createdAt more than 5 minutes ahead is refused.
      await assert.rejects(
        updateTestProfile(msgEngine, ch, {
          signer,
          ownerAddress: author,
          displayName: 'Future Sender',
          createdAt: Date.now() + 10 * 60 * 1000,
        }),
        /too far ahead/
      )
      profiles = msgEngine.getChannelMemberProfiles(ch, {
        ownerAddress: author,
      })
      assert.strictEqual(profiles[0].tag, null)
      assert.strictEqual(profiles[0].displayName, 'Tagged Sender')

      // Another account cannot write this member's profile.
      await assert.rejects(
        updateTestProfile(msgEngine, ch, {
          signer: Wallet.createRandom(),
          ownerAddress: author,
          displayName: 'Impostor',
        }),
        /must match logged-in user/
      )
    })

    it('replays the latest member tag after restart', async () => {
      const restartTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-member-tag-restart-')
      )
      const dataPath = path.join(restartTmpDir, 'data')
      const ch = `tag-restart-${uid}`
      const signer = Wallet.createRandom()
      const author = addressOf(signer)
      let restartEngine

      try {
        restartEngine = new MostBoxEngine({
          dataPath,
          disableNetwork: true,
        })
        await restartEngine.start()
        await restartEngine.createChannel(ch, 'personal', {
          ownerAddress: author,
          displayName: 'Restart Tagged',
          tag: { default: 'old', en: 'Old' },
        })
        await updateTestProfile(restartEngine, ch, {
          signer,
          ownerAddress: author,
          displayName: 'Restart Tagged',
          tag: { default: 'new', en: 'New' },
        })
        await restartEngine.stop()

        restartEngine = new MostBoxEngine({
          dataPath,
          disableNetwork: true,
        })
        await restartEngine.start()
        let profiles = restartEngine.getChannelMemberProfiles(ch, {
          ownerAddress: author,
        })
        assert.deepStrictEqual(profiles[0].tag, { default: 'new', en: 'New' })

        await updateTestProfile(restartEngine, ch, {
          signer,
          ownerAddress: author,
          displayName: 'Restart Tagged',
          tag: null,
        })
        await restartEngine.stop()

        restartEngine = new MostBoxEngine({
          dataPath,
          disableNetwork: true,
        })
        await restartEngine.start()
        profiles = restartEngine.getChannelMemberProfiles(ch, {
          ownerAddress: author,
        })
        assert.strictEqual(profiles[0].tag, null)
        assert.strictEqual(profiles[0].displayName, 'Restart Tagged')
      } finally {
        if (restartEngine) await restartEngine.stop().catch(() => {})
        fs.rmSync(restartTmpDir, { recursive: true, force: true })
      }
    })

    it('persists message client id and structured mentions', async () => {
      const ch = `mention-msg-${uid}`
      const signer = Wallet.createRandom()
      const author = addressOf(signer)
      const mentioned = '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd'
      const clientMessageId = '11111111-1111-4111-8111-111111111111'
      const content = 'hello @Visitor'
      const mentions = [
        {
          address: mentioned,
          label: 'Visitor',
          start: 6,
          end: 14,
        },
      ]

      await msgEngine.createChannel(ch, 'personal', {
        ownerAddress: author,
        displayName: 'Service',
      })

      const msg = await sendTestMessage(msgEngine, ch, content, {
        signer,
        ownerAddress: author,
        authorName: 'Service',
        id: clientMessageId,
        mentions,
      })

      assert.strictEqual(msg.clientMessageId, clientMessageId)
      assert.deepStrictEqual(msg.mentions, mentions)

      const messages = await msgEngine.getChannelMessages(ch, {
        ownerAddress: author,
      })
      const saved = messages.find(item => item.content === content)
      assert.strictEqual(saved.clientMessageId, clientMessageId)
      assert.deepStrictEqual(saved.mentions, msg.mentions)
    })

    it('rejects invalid strict mention and client message fields', async () => {
      const ch = `bad-mention-${uid}`
      const signer = Wallet.createRandom()
      const author = addressOf(signer)
      const cid = 'bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku'
      const fileName = `chat-file/${ch}/photo.png`
      const link = `most://${cid}?filename=${encodeURIComponent(fileName)}`
      await msgEngine.createChannel(ch, 'personal', {
        ownerAddress: author,
        displayName: 'Service',
      })
      const send = (content, fields) =>
        sendTestMessage(msgEngine, ch, content, {
          signer,
          ownerAddress: author,
          ...fields,
        })
      const visitor = {
        address: '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd',
        label: 'Visitor',
        start: 0,
        end: 8,
      }

      await assert.rejects(send('hello', { id: 'not-a-uuid' }), /invalid id/)
      await assert.rejects(
        send('hello @Visitor', { mentions: 'bad' }),
        /invalid mentions/
      )
      await assert.rejects(
        send('hello @Visitor', { mentions: [visitor] }),
        /invalid mentions/
      )
      await assert.rejects(
        send(link, {
          attachment: { kind: 'image', cid, fileName, link },
          mentions: [visitor],
        }),
        /invalid mentions/
      )
      await assert.rejects(send(' padded '), /content/)
    })

    it('only writes messages the signed-in account signed for this channel', async () => {
      const ch = `signed-only-${uid}`
      const other = `signed-other-${uid}`
      const signer = Wallet.createRandom()
      const author = addressOf(signer)
      await msgEngine.createChannel(ch, 'personal', { ownerAddress: author })
      const otherChannel = await msgEngine.createChannel(other, 'personal', {
        ownerAddress: author,
      })
      const channelId = msgEngine.resolveChannelKey(ch, {
        ownerAddress: author,
      })

      const forged = await signedMessage(channelId, 'hello', { signer })
      forged.body.content = 'changed'
      await assert.rejects(
        msgEngine.sendMessage(ch, forged, { ownerAddress: author }),
        /bad signature/
      )

      const elsewhere = await signedMessage(otherChannel.channelKey, 'hi', {
        signer,
      })
      await assert.rejects(
        msgEngine.sendMessage(ch, elsewhere, { ownerAddress: author }),
        /channel mismatch/
      )

      const stranger = Wallet.createRandom()
      const impostor = await signedMessage(channelId, 'hi', {
        signer: stranger,
      })
      await assert.rejects(
        msgEngine.sendMessage(ch, impostor, { ownerAddress: author }),
        /author must match/
      )

      const signed = await signedMessage(channelId, 'once', { signer })
      const first = await msgEngine.sendMessage(ch, signed, {
        ownerAddress: author,
      })
      const retry = await msgEngine.sendMessage(ch, signed, {
        ownerAddress: author,
      })
      assert.strictEqual(retry.timestamp, first.timestamp)
      const conflicting = await signedMessage(channelId, 'twice', {
        signer,
        id: signed.body.id,
      })
      await assert.rejects(
        msgEngine.sendMessage(ch, conflicting, { ownerAddress: author }),
        /already identifies another message/
      )

      const messages = await msgEngine.getChannelMessages(ch, {
        ownerAddress: author,
      })
      assert.deepStrictEqual(
        messages.filter(item => item.type === 'message').map(m => m.content),
        ['once']
      )
    })

    it('profile sync does not rewrite saved chat message snapshots', async () => {
      const signer = Wallet.createRandom()
      const author = addressOf(signer)
      const chatChannel = `profile-chat-${uid}`
      const oldProfile = {
        ownerAddress: author,
        displayName: 'Old Profile',
        avatar: 'old.png',
      }
      const freshProfile = {
        ownerAddress: author,
        displayName: 'Fresh Profile',
        avatar: '/avatars/default/panda.svg',
        syncUpdatedAt: 2000,
      }

      await msgEngine.createChannel(chatChannel, 'public', oldProfile)
      await sendTestMessage(msgEngine, chatChannel, 'hello profile', {
        signer,
        ownerAddress: author,
        authorName: oldProfile.displayName,
        avatar: oldProfile.avatar,
      })

      msgEngine.saveUserProfile(author, freshProfile)

      const chatMessages = await msgEngine.getChannelMessages(chatChannel, {
        ownerAddress: author,
      })
      const chatMessage = chatMessages.find(
        message => message.content === 'hello profile'
      )
      assert.strictEqual(chatMessage.authorName, oldProfile.displayName)
      assert.strictEqual(chatMessage.avatar, oldProfile.avatar)
    })

    it('stores channel attachment metadata', async () => {
      const ch = `attach-${uid}`
      const cid = 'bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku'
      const fileName = `chat-file/${ch}/photo.png`
      const link = `most://${cid}?filename=${encodeURIComponent(fileName)}`
      await msgEngine.createChannel(ch)

      const msg = await sendTestMessage(msgEngine, ch, link, {
        attachment: {
          kind: 'image',
          cid,
          fileName,
          link,
          mimeType: 'image/png',
          size: 123,
        },
      })

      assert.strictEqual(msg.attachment.kind, 'image')
      assert.strictEqual(msg.attachment.fileName, fileName)
      assert.strictEqual(msg.attachment.link, link)

      const messages = await msgEngine.getChannelMessages(ch)
      assert.deepStrictEqual(messages[0].attachment, msg.attachment)
    })

    it('keeps bare chat attachment filenames unchanged', async () => {
      const ch = `old-attach-${uid}`
      const cid = 'bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku'
      const fileName = '#18.txt'
      const link = `most://${cid}?filename=${encodeURIComponent(fileName)}`
      await msgEngine.createChannel(ch)

      await sendTestMessage(msgEngine, ch, link, {
        attachment: {
          kind: 'text',
          cid,
          fileName,
          link,
          size: 18,
        },
      })

      const messages = await msgEngine.getChannelMessages(ch)
      assert.strictEqual(messages[0].attachment.fileName, fileName)
      assert.strictEqual(messages[0].attachment.link, link)
      assert.strictEqual(messages[0].content, link)
    })

    it('does not double-prefix normalized chat attachment filenames', async () => {
      const ch = `norm-attach-${uid}`
      const cid = 'bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku'
      const fileName = `chat-file/${ch}/a.txt`
      const link = `most://${cid}?filename=${encodeURIComponent(fileName)}`
      await msgEngine.createChannel(ch)

      await sendTestMessage(msgEngine, ch, link, {
        attachment: {
          kind: 'text',
          cid,
          fileName,
          link,
          size: 1,
        },
      })

      const messages = await msgEngine.getChannelMessages(ch)
      assert.strictEqual(messages[0].attachment.fileName, fileName)
      assert.strictEqual(messages[0].attachment.link, link)
      assert.strictEqual(messages[0].content, link)
    })

    it('rejects invalid attachment metadata', async () => {
      const ch = `bad-attach-${uid}`
      await msgEngine.createChannel(ch)

      await assert.rejects(
        sendTestMessage(msgEngine, ch, 'bad attachment', {
          attachment: {
            kind: 'image',
            cid: 'not-a-cid',
            fileName: 'chat-file/bad/photo.png',
            link: 'most://not-a-cid?filename=chat-file%2Fbad%2Fphoto.png',
          },
        }),
        /invalid attachment/
      )
    })

    it('emits one channel message event for a local append', async () => {
      const ch = `event-${uid}`
      const events = []
      let channelKey = ''
      const onMessage = data => {
        if (data.channel === channelKey) events.push(data)
      }

      msgEngine.on('channel:message', onMessage)
      try {
        const created = await msgEngine.createChannel(ch)
        channelKey = created.channelKey
        await sendTestMessage(msgEngine, ch, 'single event')
        await sleep(100)

        assert.strictEqual(events.length, 1)
        assert.strictEqual(events[0].message.content, 'single event')
      } finally {
        msgEngine.off('channel:message', onMessage)
      }
    })

    it('reopens the local writer core when append sees a closed session', async () => {
      const ch = `closed-session-${uid}`
      const content = 'message after closed session'
      await msgEngine.createChannel(ch)

      const originalAppend = Hypercore.prototype.append
      let injected = false
      Hypercore.prototype.append = async function appendWithClosedSession(
        blocks,
        opts
      ) {
        const entries = Array.isArray(blocks) ? blocks : [blocks]
        if (
          !injected &&
          entries.some(entry => entry?.body?.content === content)
        ) {
          injected = true
          throw HypercoreError.SESSION_CLOSED(
            'Cannot append to a closed session',
            this.discoveryKey
          )
        }
        return originalAppend.call(this, blocks, opts)
      }

      try {
        const message = await sendTestMessage(msgEngine, ch, content)
        const messages = await msgEngine.getChannelMessages(ch)

        assert.strictEqual(injected, true)
        assert.strictEqual(message.content, content)
        assert.ok(messages.some(item => item.content === content))
      } finally {
        Hypercore.prototype.append = originalAppend
      }
    })

    it('replaces the local writer core when append sees a readonly session', async () => {
      const ch = `readonly-session-${uid}`
      const content = 'message after readonly session'
      const created = await msgEngine.createChannel(ch)

      const originalAppend = Hypercore.prototype.append
      let injected = false
      Hypercore.prototype.append = async function appendWithReadonlySession(
        blocks,
        opts
      ) {
        const entries = Array.isArray(blocks) ? blocks : [blocks]
        if (
          !injected &&
          entries.some(entry => entry?.body?.content === content)
        ) {
          injected = true
          const err = new Error(
            'SESSION_NOT_WRITABLE: cannot append to a readonly core'
          )
          err.code = 'SESSION_NOT_WRITABLE'
          throw err
        }
        return originalAppend.call(this, blocks, opts)
      }

      try {
        const message = await sendTestMessage(msgEngine, ch, content)
        const messages = await msgEngine.getChannelMessages(ch)
        const channel = msgEngine.listChannels().find(item => item.name === ch)

        assert.strictEqual(injected, true)
        assert.strictEqual(message.content, content)
        assert.ok(messages.some(item => item.content === content))
        assert.ok(channel)
        assert.notStrictEqual(
          channel.localWriterCoreKey,
          created.localWriterCoreKey
        )
        assert.ok(channel.writerCoreKeys.includes(created.localWriterCoreKey))
      } finally {
        Hypercore.prototype.append = originalAppend
      }
    })

    it('retrieves messages in order', async () => {
      const ch = `order-${uid}`
      await msgEngine.createChannel(ch)
      await sendTestMessage(msgEngine, ch, 'first')
      await sendTestMessage(msgEngine, ch, 'second')
      await sendTestMessage(msgEngine, ch, 'third')

      const messages = await msgEngine.getChannelMessages(ch)
      assert.strictEqual(messages.length, 3)
      assert.strictEqual(messages[0].content, 'first')
      assert.strictEqual(messages[2].content, 'third')
    })

    it('keeps replies ordered when peer clocks differ', async () => {
      const clockTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-channel-clock-test-')
      )
      const firstDataPath = path.join(clockTmpDir, 'first')
      const secondDataPath = path.join(clockTmpDir, 'second')
      const ch = `clock-${uid}`
      let firstEngine
      let secondEngine
      let replication

      try {
        firstEngine = new MostBoxEngine({
          dataPath: firstDataPath,
          disableNetwork: true,
        })
        secondEngine = new MostBoxEngine({
          dataPath: secondDataPath,
          disableNetwork: true,
        })
        await firstEngine.start()
        await secondEngine.start()

        await firstEngine.createChannel(ch, 'public')
        await secondEngine.createChannel(ch, 'public')
        replication = firstEngine.replicateWith(secondEngine)

        await withMockedDateNow(1000, () =>
          sendTestMessage(firstEngine, ch, 'A1')
        )
        await waitForChannelMessage(secondEngine, ch, 'A1')

        await withMockedDateNow(10000, () =>
          sendTestMessage(secondEngine, ch, 'B1')
        )
        await waitForChannelMessage(firstEngine, ch, 'B1')

        await withMockedDateNow(2000, () =>
          sendTestMessage(firstEngine, ch, 'A2')
        )
        await waitForChannelMessage(secondEngine, ch, 'A2')

        const firstMessages = await firstEngine.getChannelMessages(ch)
        const secondMessages = await secondEngine.getChannelMessages(ch)
        assert.deepStrictEqual(
          firstMessages.map(message => message.content),
          ['A1', 'B1', 'A2']
        )
        assert.deepStrictEqual(
          secondMessages.map(message => message.content),
          ['A1', 'B1', 'A2']
        )
        assert.ok(
          firstMessages[2].timestamp > firstMessages[1].timestamp,
          'follow-up message timestamp should advance past seen peer reply'
        )
      } finally {
        replication?.close()
        if (firstEngine) await firstEngine.stop().catch(() => {})
        if (secondEngine) await secondEngine.stop().catch(() => {})
        fs.rmSync(clockTmpDir, { recursive: true, force: true })
      }
    })

    it('does not let a peer clock far ahead drag local timestamps', async () => {
      const clockTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-channel-future-test-')
      )
      const ch = `future-${uid}`
      const hour = 60 * 60 * 1000
      let firstEngine
      let secondEngine
      let replication

      try {
        firstEngine = new MostBoxEngine({
          dataPath: path.join(clockTmpDir, 'first'),
          disableNetwork: true,
        })
        secondEngine = new MostBoxEngine({
          dataPath: path.join(clockTmpDir, 'second'),
          disableNetwork: true,
        })
        await firstEngine.start()
        await secondEngine.start()
        await firstEngine.createChannel(ch, 'public')
        await secondEngine.createChannel(ch, 'public')
        replication = firstEngine.replicateWith(secondEngine)

        await withMockedDateNow(hour, () =>
          sendTestMessage(secondEngine, ch, 'from the future')
        )
        await waitForChannelMessage(firstEngine, ch, 'from the future')
        const local = await withMockedDateNow(2000, () =>
          sendTestMessage(firstEngine, ch, 'local')
        )

        assert.strictEqual(local.timestamp, 2000)
        const messages = await firstEngine.getChannelMessages(ch)
        assert.deepStrictEqual(
          messages.map(message => message.content),
          ['local', 'from the future']
        )
      } finally {
        replication?.close()
        if (firstEngine) await firstEngine.stop().catch(() => {})
        if (secondEngine) await secondEngine.stop().catch(() => {})
        fs.rmSync(clockTmpDir, { recursive: true, force: true })
      }
    })

    it('carries a signed member profile to another node', async () => {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'most-profile-sync-'))
      const ch = `profile-sync-${uid}`
      const signer = Wallet.createRandom()
      let firstEngine
      let secondEngine
      let replication
      try {
        firstEngine = new MostBoxEngine({
          dataPath: path.join(tmp, 'first'),
          disableNetwork: true,
        })
        secondEngine = new MostBoxEngine({
          dataPath: path.join(tmp, 'second'),
          disableNetwork: true,
        })
        await firstEngine.start()
        await secondEngine.start()
        await firstEngine.createChannel(ch, 'public')
        await secondEngine.createChannel(ch, 'public')
        replication = firstEngine.replicateWith(secondEngine)

        await updateTestProfile(firstEngine, ch, {
          signer,
          displayName: 'Remote Member',
          tag: { en: 'Host' },
        })
        const deadline = Date.now() + 5000
        let member
        while (!member && Date.now() < deadline) {
          await secondEngine.getChannelMessages(ch)
          member = secondEngine
            .getChannelMemberProfiles(ch)
            .find(item => item.address === addressOf(signer))
          if (!member) await sleep(25)
        }
        assert.ok(member, 'profile did not reach the other node')
        assert.strictEqual(member.displayName, 'Remote Member')
        assert.deepStrictEqual(member.tag, { en: 'Host' })
      } finally {
        replication?.close()
        if (firstEngine) await firstEngine.stop().catch(() => {})
        if (secondEngine) await secondEngine.stop().catch(() => {})
        fs.rmSync(tmp, { recursive: true, force: true })
      }
    })

    it('supports pagination with limit', async () => {
      const ch = `limit-${uid}`
      await msgEngine.createChannel(ch)
      for (let i = 0; i < 5; i++) {
        await sendTestMessage(msgEngine, ch, `msg${i}`)
      }

      const messages = await msgEngine.getChannelMessages(ch, {
        limit: 2,
      })
      assert.strictEqual(messages.length, 2)
      assert.strictEqual(messages[0].content, 'msg3')
      assert.strictEqual(messages[1].content, 'msg4')
    })

    it('supports pagination with offset', async () => {
      const ch = `offset-${uid}`
      await msgEngine.createChannel(ch)
      for (let i = 0; i < 5; i++) {
        await sendTestMessage(msgEngine, ch, `msg${i}`)
      }

      const messages = await msgEngine.getChannelMessages(ch, {
        limit: 2,
        offset: 2,
      })
      assert.strictEqual(messages.length, 2)
      assert.strictEqual(messages[0].content, 'msg1')
      assert.strictEqual(messages[1].content, 'msg2')
    })

    it('throws for empty message content', async () => {
      const ch = `empty-${uid}`
      await msgEngine.createChannel(ch)
      await assert.rejects(sendTestMessage(msgEngine, ch, ''), /content/)
    })

    it('throws for non-existent channel', async () => {
      await assert.rejects(
        sendTestMessage(msgEngine, 'nonexistent', 'test'),
        /频道不存在/
      )
    })
  })

  describe('leaveChannel()', () => {
    it('leaves a channel', async () => {
      await engine.createChannel(`leave-${uid}`)
      const result = await engine.leaveChannel(`leave-${uid}`)
      assert.ok(Array.isArray(result))
      assert.ok(!result.some(c => c.name === `leave-${uid}`))
    })

    it('throws for non-existent channel', async () => {
      await assert.rejects(engine.leaveChannel('does-not-exist'), /频道不存在/)
    })
  })

  describe('getChannelPeers()', () => {
    it('returns empty array for new channel', async () => {
      await engine.createChannel(`peers-${uid}`)
      const peers = engine.getChannelPeers(`peers-${uid}`)
      assert.ok(Array.isArray(peers))
      assert.strictEqual(peers.length, 0)
    })

    it('includes remote peer member addresses from channel hello', async () => {
      const peerTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-channel-peer-test-')
      )
      const firstDataPath = path.join(peerTmpDir, 'first')
      const secondDataPath = path.join(peerTmpDir, 'second')
      const channelName = `peers-remote-${uid}`
      const alice = `0x${'1'.repeat(40)}`
      const bob = `0x${'2'.repeat(40)}`
      let firstEngine
      let secondEngine
      let replication

      try {
        fs.mkdirSync(firstDataPath, { recursive: true })
        fs.mkdirSync(secondDataPath, { recursive: true })
        firstEngine = new MostBoxEngine({
          dataPath: firstDataPath,
          disableNetwork: true,
        })
        secondEngine = new MostBoxEngine({
          dataPath: secondDataPath,
          disableNetwork: true,
        })
        await firstEngine.start()
        await secondEngine.start()

        await firstEngine.createChannel(channelName, 'public', {
          ownerAddress: alice,
          displayName: 'Alice',
        })
        await secondEngine.createChannel(channelName, 'public', {
          ownerAddress: bob,
          displayName: 'Bob',
        })

        replication = firstEngine.replicateWith(secondEngine)
        const remotePeer = await waitForChannelPeerAddress(
          firstEngine,
          channelName,
          bob,
          { ownerAddress: alice }
        )

        assert.notStrictEqual(remotePeer.peerId, firstEngine.getNodeId())
      } finally {
        replication?.close()
        if (firstEngine) await firstEngine.stop().catch(() => {})
        if (secondEngine) await secondEngine.stop().catch(() => {})
        fs.rmSync(peerTmpDir, { recursive: true, force: true })
      }
    })
  })

  describe('channel presence', () => {
    it('emits transient voice events without storing them in channel history', async () => {
      const channelName = `voice-${uid}`
      const alice = addressOf(defaultSigner)
      const events = []
      const onVoice = event => {
        if (event.channelKey === resolveChannelHandle(channelName).channelKey)
          events.push(event)
      }

      engine.on('channel:voice', onVoice)
      try {
        await engine.createChannel(channelName, 'personal', {
          ownerAddress: alice,
          displayName: 'Alice',
        })
        const messagesBefore = await engine.getChannelMessages(channelName, {
          ownerAddress: alice,
        })

        const result = engine.sendChannelVoiceEvent(
          channelName,
          await signedVoice(
            resolveChannelHandle(channelName).channelKey,
            'join',
            'voice-alice',
            {
              micMuted: false,
              displayName: 'Alice',
              avatar: '/avatars/default/mint.svg',
            }
          ),
          {
            ownerAddress: alice,
            sourceId: 'ws:alice',
          }
        )

        assert.strictEqual(result.event, 'join')
        assert.strictEqual(result.sender.address, alice)
        assert.strictEqual(result.sender.displayName, 'Alice')
        assert.strictEqual(result.micMuted, false)
        assert.strictEqual(events.length, 1)
        assert.strictEqual(events[0].sessionId, 'voice-alice')

        const messages = await engine.getChannelMessages(channelName, {
          ownerAddress: alice,
        })
        assert.strictEqual(messages.length, messagesBefore.length)
        assert.ok(!messages.some(message => message.type === 'channel-voice'))
      } finally {
        engine.off('channel:voice', onVoice)
      }
    })

    it('tracks local sessions and keeps profile separate from heartbeat', async () => {
      const channelName = `presence-local-${uid}`
      const alice = addressOf(defaultSigner)
      const events = []
      const onPresence = event => {
        if (event.channelKey === resolveChannelHandle(channelName).channelKey)
          events.push(event)
      }

      engine.on('channel:presence', onPresence)
      try {
        await engine.createChannel(channelName, 'personal', {
          ownerAddress: alice,
          displayName: 'Alice old',
        })
        const now = Date.now()

        await withMockedDateNow(now, async () => {
          engine.joinChannelPresence(
            channelName,
            await presenceOptions(engine, channelName, 'online', {
              ownerAddress: alice,
              sessionId: 'one',
              displayName: 'Alice',
              avatar: 'https://example.test/a.png',
              profileUpdatedAt: 1,
            })
          )
        })
        await withMockedDateNow(now + 1000, async () => {
          engine.heartbeatChannelPresence(
            channelName,
            await presenceOptions(engine, channelName, 'heartbeat', {
              ownerAddress: alice,
              sessionId: 'one',
            })
          )
        })

        let presence = engine.getChannelPresence(channelName, {
          ownerAddress: alice,
        })
        assert.strictEqual(presence.length, 1)
        assert.strictEqual(presence[0].address, alice)
        assert.strictEqual(presence[0].displayName, 'Alice')
        assert.strictEqual(presence[0].avatar, 'https://example.test/a.png')
        assert.strictEqual(presence[0].lastSeen, now + 1000)

        engine.joinChannelPresence(
          channelName,
          await presenceOptions(engine, channelName, 'online', {
            ownerAddress: alice,
            sessionId: 'two',
            displayName: 'Alice new',
            avatar: 'https://example.test/new.png',
            profileUpdatedAt: 2,
          })
        )
        engine.leaveChannelPresence(
          channelName,
          await presenceOptions(engine, channelName, 'offline', {
            ownerAddress: alice,
            sessionId: 'one',
          })
        )
        presence = engine.getChannelPresence(channelName, {
          ownerAddress: alice,
        })
        assert.strictEqual(presence.length, 1)
        assert.strictEqual(presence[0].displayName, 'Alice new')
        assert.strictEqual(presence[0].online, true)

        engine.leaveChannelPresence(
          channelName,
          await presenceOptions(engine, channelName, 'offline', {
            ownerAddress: alice,
            sessionId: 'two',
          })
        )
        presence = engine.getChannelPresence(channelName, {
          ownerAddress: alice,
        })
        assert.strictEqual(presence.length, 0)
        assert.ok(events.some(event => event.status === 'online'))
        assert.ok(events.some(event => event.status === 'profile'))
        assert.ok(events.some(event => event.status === 'offline'))
      } finally {
        engine.off('channel:presence', onPresence)
      }
    })

    it('accepts presence profile without a profile timestamp', async () => {
      const channelName = `presence-profile-no-ts-${uid}`
      const service = addressOf(defaultSigner)
      const now = Date.now()

      await engine.createChannel(channelName, 'personal', {
        ownerAddress: service,
        displayName: 'ST AI Support',
      })

      await withMockedDateNow(now, async () => {
        engine.joinChannelPresence(
          channelName,
          await presenceOptions(engine, channelName, 'online', {
            ownerAddress: service,
            sessionId: 'service-ai',
            displayName: 'ST AI Support',
            avatar: 'https://example.test/service.png',
          })
        )
      })

      const presence = engine.getChannelPresence(channelName, {
        ownerAddress: service,
      })
      assert.strictEqual(presence.length, 1)
      assert.strictEqual(presence[0].displayName, 'ST AI Support')
      assert.strictEqual(presence[0].avatar, 'https://example.test/service.png')
      assert.strictEqual(presence[0].profileUpdatedAt, now)
    })

    it('expires stale sessions after the presence timeout', async () => {
      const channelName = `presence-timeout-${uid}`
      const alice = addressOf(defaultSigner)
      await engine.createChannel(channelName, 'personal', {
        ownerAddress: alice,
        displayName: 'Alice',
      })

      const now = Date.now()
      await withMockedDateNow(now, async () => {
        engine.joinChannelPresence(
          channelName,
          await presenceOptions(engine, channelName, 'online', {
            ownerAddress: alice,
            sessionId: 'stale',
            displayName: 'Alice',
          })
        )
      })
      await withMockedDateNow(now + 45 * 1000 + 1, async () => {
        engine.pruneChannelPresence()
      })

      const presence = engine.getChannelPresence(channelName, {
        ownerAddress: alice,
      })
      assert.strictEqual(presence.length, 0)
    })

    it('replicates presence over channel peer streams', async () => {
      const presenceTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-channel-presence-test-')
      )
      const firstDataPath = path.join(presenceTmpDir, 'first')
      const secondDataPath = path.join(presenceTmpDir, 'second')
      const channelName = `presence-remote-${uid}`
      const alice = addressOf(defaultSigner)
      const bob = `0x${'4'.repeat(40)}`
      let firstEngine
      let secondEngine
      let replication

      try {
        fs.mkdirSync(firstDataPath, { recursive: true })
        fs.mkdirSync(secondDataPath, { recursive: true })
        firstEngine = new MostBoxEngine({
          dataPath: firstDataPath,
          disableNetwork: true,
        })
        secondEngine = new MostBoxEngine({
          dataPath: secondDataPath,
          disableNetwork: true,
        })
        await firstEngine.start()
        await secondEngine.start()

        await firstEngine.createChannel(channelName, 'public', {
          ownerAddress: alice,
          displayName: 'Alice',
        })
        await secondEngine.createChannel(channelName, 'public', {
          ownerAddress: bob,
          displayName: 'Bob',
        })

        replication = firstEngine.replicateWith(secondEngine)
        await sleep(25)
        firstEngine.joinChannelPresence(
          channelName,
          await presenceOptions(firstEngine, channelName, 'online', {
            ownerAddress: alice,
            sessionId: 'alice-tab',
            displayName: 'Alice Live',
            avatar: 'https://example.test/alice.png',
            profileUpdatedAt: 3,
          })
        )

        const remotePresence = await waitForChannelPresenceAddress(
          secondEngine,
          channelName,
          alice,
          { ownerAddress: bob }
        )
        assert.strictEqual(remotePresence.displayName, 'Alice Live')
        assert.strictEqual(
          remotePresence.avatar,
          'https://example.test/alice.png'
        )

        firstEngine.leaveChannelPresence(
          channelName,
          await presenceOptions(firstEngine, channelName, 'offline', {
            ownerAddress: alice,
            sessionId: 'alice-tab',
          })
        )
        const start = Date.now()
        while (Date.now() - start < 5000) {
          const presence = secondEngine.getChannelPresence(channelName, {
            ownerAddress: bob,
          })
          if (!presence.some(item => item.address === alice)) return
          await sleep(25)
        }
        throw new Error('Remote presence did not go offline')
      } finally {
        replication?.close()
        if (firstEngine) await firstEngine.stop().catch(() => {})
        if (secondEngine) await secondEngine.stop().catch(() => {})
        fs.rmSync(presenceTmpDir, { recursive: true, force: true })
      }
    })
  })

  describe('setChannelRemark()', () => {
    it('sets a remark for a channel', async () => {
      await engine.createChannel(`remark-${uid}`, 'personal', {
        ownerAddress: '0x1234567890abcdef1234567890abcdef12345678',
      })
      const remark = engine.setChannelRemark(`remark-${uid}`, '我的备注', {
        ownerAddress: '0x1234567890abcdef1234567890abcdef12345678',
      })
      assert.strictEqual(remark, '我的备注')

      const channels = engine.listChannels({
        ownerAddress: '0x1234567890abcdef1234567890abcdef12345678',
      })
      const ch = channels.find(c => c.name === `remark-${uid}`)
      assert.strictEqual(ch.remark, '我的备注')
    })

    it('updates an existing remark', async () => {
      await engine.createChannel(`remark-up-${uid}`, 'personal', {
        ownerAddress: '0x1234567890abcdef1234567890abcdef12345678',
      })
      engine.setChannelRemark(`remark-up-${uid}`, '旧备注', {
        ownerAddress: '0x1234567890abcdef1234567890abcdef12345678',
      })
      const remark = engine.setChannelRemark(`remark-up-${uid}`, '新备注', {
        ownerAddress: '0x1234567890abcdef1234567890abcdef12345678',
      })
      assert.strictEqual(remark, '新备注')
    })

    it('clears remark when empty string provided', async () => {
      await engine.createChannel(`remark-cl-${uid}`, 'personal', {
        ownerAddress: '0x1234567890abcdef1234567890abcdef12345678',
      })
      engine.setChannelRemark(`remark-cl-${uid}`, '有备注', {
        ownerAddress: '0x1234567890abcdef1234567890abcdef12345678',
      })
      const remark = engine.setChannelRemark(`remark-cl-${uid}`, '', {
        ownerAddress: '0x1234567890abcdef1234567890abcdef12345678',
      })
      assert.strictEqual(remark, '')

      const channels = engine.listChannels({
        ownerAddress: '0x1234567890abcdef1234567890abcdef12345678',
      })
      const ch = channels.find(c => c.name === `remark-cl-${uid}`)
      assert.strictEqual(ch.remark, '')
    })

    it('throws for non-existent channel', async () => {
      assert.throws(
        () =>
          engine.setChannelRemark('nonexistent', 'test', {
            ownerAddress: '0x1234567890abcdef1234567890abcdef12345678',
          }),
        /频道不存在/
      )
    })

    it('throws for remark exceeding max length', async () => {
      await engine.createChannel(`remark-len-${uid}`, 'personal', {
        ownerAddress: '0x1234567890abcdef1234567890abcdef12345678',
      })
      assert.throws(
        () =>
          engine.setChannelRemark(`remark-len-${uid}`, 'a'.repeat(51), {
            ownerAddress: '0x1234567890abcdef1234567890abcdef12345678',
          }),
        /备注最多 50 个字符/
      )
    })

    it('throws without ownerAddress', async () => {
      await engine.createChannel(`remark-no-${uid}`)
      assert.throws(
        () => engine.setChannelRemark(`remark-no-${uid}`, 'test'),
        /需要登录/
      )
    })
  })

  describe('setChannelPinned()', () => {
    it('sets a per-user pin flag for a channel', async () => {
      const ownerAddress = '0x1234567890abcdef1234567890abcdef12345678'
      const otherAddress = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
      const channelName = `pin-${uid}`
      await engine.createChannel(channelName, 'personal', { ownerAddress })

      const pinned = engine.setChannelPinned(channelName, true, {
        ownerAddress,
      })

      assert.strictEqual(pinned, true)
      const ownerChannels = engine.listChannels({ ownerAddress })
      const otherChannels = engine.listChannels({ ownerAddress: otherAddress })
      assert.strictEqual(
        ownerChannels.find(c => c.name === channelName).pinned,
        true
      )
      assert.strictEqual(
        otherChannels.some(c => c.name === channelName),
        false
      )

      const unpinned = engine.setChannelPinned(channelName, false, {
        ownerAddress,
      })
      assert.strictEqual(unpinned, false)
      assert.strictEqual(
        engine.listChannels({ ownerAddress }).find(c => c.name === channelName)
          .pinned,
        false
      )
    })

    it('throws without ownerAddress', async () => {
      await engine.createChannel(`pin-no-${uid}`)
      assert.throws(
        () => engine.setChannelPinned(`pin-no-${uid}`, true),
        /需要登录/
      )
    })
  })

  describe('setChannelFolded()', () => {
    it('stores a per-user tri-state fold preference', async () => {
      const ownerAddress = '0x1234567890abcdef1234567890abcdef12345678'
      const channelName = `fold-${uid}`
      await engine.createChannel(channelName, 'personal', { ownerAddress })
      const findChannel = () =>
        engine.listChannels({ ownerAddress }).find(c => c.name === channelName)

      assert.strictEqual(findChannel().folded, undefined)
      assert.strictEqual(
        engine.setChannelFolded(channelName, true, { ownerAddress }),
        true
      )
      assert.strictEqual(findChannel().folded, true)
      assert.strictEqual(
        engine.setChannelFolded(channelName, false, { ownerAddress }),
        false
      )
      assert.strictEqual(findChannel().folded, false)
    })

    it('throws without ownerAddress', async () => {
      await engine.createChannel(`fold-no-${uid}`)
      assert.throws(
        () => engine.setChannelFolded(`fold-no-${uid}`, true),
        /需要登录/
      )
    })
  })

  describe('getDisplayName() and setDisplayName()', () => {
    it('returns null initially', () => {
      const name = engine.getDisplayName()
      assert.strictEqual(name, null)
    })

    it('sets and gets display name', () => {
      const result = engine.setDisplayName('TestUser')
      assert.strictEqual(result, true)
      assert.strictEqual(engine.getDisplayName(), 'TestUser')
    })
  })

  describe('joinChannel()', () => {
    it('joins an existing channel by handle', async () => {
      const created = await engine.createChannel(`join-${uid}`, 'group')
      const joined = await engine.joinChannel(`join-${uid}`)
      assert.strictEqual(joined.name, `join-${uid}`)
      assert.strictEqual(joined.key, created.key)

      const channels = engine.listChannels()
      assert.ok(channels.find(c => c.name === `join-${uid}`))
    })

    it('keeps one channel record when create and join race', async () => {
      const channelId = `race-join-${uid}`
      const owner = `0x${'1'.repeat(40)}`
      const member = `0x${'2'.repeat(40)}`

      const results = await Promise.allSettled([
        engine.createChannel(channelId, 'public', {
          ownerAddress: owner,
          remark: 'Support group',
        }),
        engine.joinChannel(channelId, { ownerAddress: member }),
      ])

      const channelKey = resolveChannelHandle(channelId).channelKey
      const records = engine
        .listChannels()
        .filter(channel => channel.channelKey === channelKey)
      assert.strictEqual(records.length, 1)
      assert.deepEqual(
        results.map(result => result.status),
        ['fulfilled', 'fulfilled']
      )
      for (const address of [owner, member]) {
        assert.ok(
          engine
            .listChannels({ ownerAddress: address })
            .some(channel => channel.channelKey === channelKey)
        )
      }
    })

    it('creates a new channel when it was not created before', async () => {
      const joined = await engine.joinChannel(`new-join-${uid}`)
      assert.strictEqual(joined.name, `new-join-${uid}`)
      assert.ok(joined.channelKey)
    })

    it('returns existing if already joined', async () => {
      await engine.createChannel(`existing-join-${uid}`)
      const r1 = await engine.joinChannel(`existing-join-${uid}`)
      const r2 = await engine.joinChannel(`existing-join-${uid}`)
      assert.strictEqual(r1.key, r2.key)
    })

    it('announces sync availability when an empty local channel later learns remote cores', async () => {
      const syncTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-channel-sync-available-test-')
      )
      const sourceDataPath = path.join(syncTmpDir, 'source')
      const emptyDataPath = path.join(syncTmpDir, 'empty')
      const channelName = `sync-${uid}`
      let sourceEngine
      let emptyEngine
      let replication

      try {
        sourceEngine = new MostBoxEngine({
          dataPath: sourceDataPath,
          disableNetwork: true,
        })
        emptyEngine = new MostBoxEngine({
          dataPath: emptyDataPath,
          disableNetwork: true,
        })
        await sourceEngine.start()
        await emptyEngine.start()

        const sourceChannel = await sourceEngine.createChannel(channelName)
        await sendTestMessage(
          sourceEngine,
          sourceChannel.channelKey,
          'before sync'
        )
        const emptyChannel = await emptyEngine.joinChannel(channelName)
        const initialMessages =
          await emptyEngine.getChannelMessages(channelName)
        assert.ok(
          !initialMessages.some(message => message.content === 'before sync')
        )

        const syncEvents = []
        emptyEngine.on('channel:sync:available', event => {
          syncEvents.push(event)
        })

        // v2: writer cores are learned only from hello after the channel proof.
        replication = sourceEngine.replicateWith(emptyEngine)
        await waitForChannelMessage(emptyEngine, channelName, 'before sync')

        const sourceEvents = syncEvents.filter(
          event => event.writerCoreKey === sourceChannel.localWriterCoreKey
        )
        assert.strictEqual(sourceEvents.length, 1)
        assert.strictEqual(sourceEvents[0].channelKey, emptyChannel.channelKey)
        assert.strictEqual(sourceEvents[0].channelId, channelName)
      } finally {
        replication?.close()
        if (sourceEngine) await sourceEngine.stop().catch(() => {})
        if (emptyEngine) await emptyEngine.stop().catch(() => {})
        fs.rmSync(syncTmpDir, { recursive: true, force: true })
      }
    })

    it('creates a writable local writer core when joining another channel', async () => {
      const joinTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-join-channel-test-')
      )
      const joinDataPath = path.join(joinTmpDir, 'data')
      fs.mkdirSync(joinDataPath, { recursive: true })
      const joinEngine = new MostBoxEngine({
        dataPath: joinDataPath,
        disableNetwork: true,
      })

      try {
        await joinEngine.start()
        const channelName = `remote-join-${uid}`
        const created = await engine.createChannel(channelName)
        const joined = await joinEngine.joinChannel(channelName)

        assert.strictEqual(joined.name, channelName)
        assert.strictEqual(joined.key, created.key)
        assert.notStrictEqual(
          joined.localWriterCoreKey,
          created.localWriterCoreKey
        )

        const message = await sendTestMessage(
          joinEngine,
          channelName,
          'hello from joiner',
          { authorName: 'Joiner' }
        )
        assert.strictEqual(message.content, 'hello from joiner')

        const messages = await joinEngine.getChannelMessages(channelName)
        assert.strictEqual(messages.length, 1)
        assert.strictEqual(messages[0].content, 'hello from joiner')

        const metadataPath = path.join(joinDataPath, 'channels.json')
        const metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf-8'))
        const channel = metadata.find(c => c.name === channelName)
        assert.ok(channel.writerCoreKeys.includes(joined.localWriterCoreKey))
        assert.strictEqual(channel.channelKey, joined.key)
      } finally {
        await joinEngine.stop().catch(() => {})
        fs.rmSync(joinTmpDir, { recursive: true, force: true })
      }
    })

    it('uses the same channel identity for independent joins by short ID', async () => {
      const mergeTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-channel-plain-id-test-')
      )
      const firstDataPath = path.join(mergeTmpDir, 'first')
      const secondDataPath = path.join(mergeTmpDir, 'second')
      const channelName = `stable-${uid}`
      let firstEngine
      let secondEngine
      let replication

      try {
        firstEngine = new MostBoxEngine({
          dataPath: firstDataPath,
          disableNetwork: true,
        })
        secondEngine = new MostBoxEngine({
          dataPath: secondDataPath,
          disableNetwork: true,
        })
        await firstEngine.start()
        await secondEngine.start()

        const first = await firstEngine.createChannel(channelName, 'public')
        const second = await secondEngine.createChannel(channelName, 'public')

        assert.strictEqual(
          first.channelKey,
          resolveChannelHandle(channelName).channelKey
        )
        assert.strictEqual(
          second.channelKey,
          resolveChannelHandle(channelName).channelKey
        )
        assert.strictEqual(first.channelKey, second.channelKey)

        await sendTestMessage(firstEngine, first.channelKey, 'from first')
        await sendTestMessage(secondEngine, second.channelKey, 'from second')
        await firstEngine.joinChannel(channelName)
        await secondEngine.joinChannel(channelName)

        replication = firstEngine.replicateWith(secondEngine)
        await waitForChannelMessage(
          secondEngine,
          second.channelKey,
          'from first'
        )
        await waitForChannelMessage(
          firstEngine,
          first.channelKey,
          'from second'
        )

        const firstMessages = await firstEngine.getChannelMessages(
          first.channelKey
        )
        const secondMessages = await secondEngine.getChannelMessages(
          second.channelKey
        )
        assert.deepStrictEqual(
          firstMessages.map(message => message.content).sort(),
          ['from first', 'from second']
        )
        assert.deepStrictEqual(
          secondMessages.map(message => message.content).sort(),
          ['from first', 'from second']
        )
      } finally {
        replication?.close()
        if (firstEngine) await firstEngine.stop().catch(() => {})
        if (secondEngine) await secondEngine.stop().catch(() => {})
        fs.rmSync(mergeTmpDir, { recursive: true, force: true })
      }
    })

    it('exchanges new channel writer cores over an existing peer connection', async () => {
      const sequenceTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-channel-sequence-test-')
      )
      const firstDataPath = path.join(sequenceTmpDir, 'first')
      const secondDataPath = path.join(sequenceTmpDir, 'second')
      const channelNames = [`seq-a-${uid}`, `seq-b-${uid}`]
      let firstEngine
      let secondEngine
      let replication

      try {
        firstEngine = new MostBoxEngine({
          dataPath: firstDataPath,
          disableNetwork: true,
        })
        secondEngine = new MostBoxEngine({
          dataPath: secondDataPath,
          disableNetwork: true,
        })
        await firstEngine.start()
        await secondEngine.start()
        replication = firstEngine.replicateWith(secondEngine)

        for (const channelName of channelNames) {
          const first = await firstEngine.createChannel(channelName, 'public', {
            discover: true,
            discoveryTimeout: 25,
          })
          await sleep(25)
          const second = await secondEngine.createChannel(
            channelName,
            'public',
            {
              discover: true,
              discoveryTimeout: 25,
            }
          )

          assert.strictEqual(
            first.channelKey,
            resolveChannelHandle(channelName).channelKey
          )
          assert.strictEqual(
            second.channelKey,
            resolveChannelHandle(channelName).channelKey
          )

          const firstMessage = `from first ${channelName}`
          const secondMessage = `from second ${channelName}`
          await sendTestMessage(firstEngine, first.channelKey, firstMessage)
          await sendTestMessage(secondEngine, second.channelKey, secondMessage)

          await waitForChannelMessage(
            secondEngine,
            second.channelKey,
            firstMessage
          )
          await waitForChannelMessage(
            firstEngine,
            first.channelKey,
            secondMessage
          )
        }
      } finally {
        replication?.close()
        if (firstEngine) await firstEngine.stop().catch(() => {})
        if (secondEngine) await secondEngine.stop().catch(() => {})
        fs.rmSync(sequenceTmpDir, { recursive: true, force: true })
      }
    })

    it('relays text messages bidirectionally across a three-node line', async () => {
      const relayTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-channel-three-node-relay-')
      )
      const engines = []
      const links = []
      const channelName = `relay-line-${uid}`

      try {
        const makeEngine = async name => {
          const nextEngine = new MostBoxEngine({
            dataPath: path.join(relayTmpDir, name),
            disableNetwork: true,
          })
          await nextEngine.start()
          engines.push(nextEngine)
          return nextEngine
        }

        const nodeA = await makeEngine('node-a')
        const nodeC = await makeEngine('node-c')
        const nodeB = await makeEngine('node-b')

        await nodeA.createChannel(channelName, 'public')
        await nodeC.createChannel(channelName, 'public')
        await nodeB.createChannel(channelName, 'public')

        links.push(nodeA.replicateWith(nodeC))
        links.push(nodeC.replicateWith(nodeB))

        await sendTestMessage(nodeA, channelName, 'A to B through C')
        await waitForChannelMessage(nodeB, channelName, 'A to B through C')

        await sendTestMessage(nodeB, channelName, 'B to A through C')
        await waitForChannelMessage(nodeA, channelName, 'B to A through C')
      } finally {
        for (const link of links) link.close()
        await Promise.allSettled(engines.map(nextEngine => nextEngine.stop()))
        fs.rmSync(relayTmpDir, { recursive: true, force: true })
      }
    })

    it('does not disclose unrelated channels over a shared peer connection', async () => {
      const isolationTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-channel-isolation-test-')
      )
      const firstDataPath = path.join(isolationTmpDir, 'first')
      const secondDataPath = path.join(isolationTmpDir, 'second')
      const sharedChannelName = `shared-${uid}`
      const privateChannelName = `private-${uid}`
      let firstEngine
      let secondEngine
      let replication

      try {
        firstEngine = new MostBoxEngine({
          dataPath: firstDataPath,
          disableNetwork: true,
        })
        secondEngine = new MostBoxEngine({
          dataPath: secondDataPath,
          disableNetwork: true,
        })
        await firstEngine.start()
        await secondEngine.start()

        const privateChannel = await firstEngine.createChannel(
          privateChannelName,
          'public'
        )
        await firstEngine.createChannel(sharedChannelName, 'public')
        await secondEngine.createChannel(sharedChannelName, 'public')
        replication = firstEngine.replicateWith(secondEngine)

        await sendTestMessage(firstEngine, sharedChannelName, 'shared message')
        await waitForChannelMessage(
          secondEngine,
          sharedChannelName,
          'shared message'
        )

        replication.close()
        replication = null
        await sleep(25)

        const independentlyCreated = await secondEngine.createChannel(
          privateChannelName,
          'public',
          { discover: true, discoveryTimeout: 0 }
        )
        assert.ok(
          !independentlyCreated.writerCoreKeys.includes(
            privateChannel.localWriterCoreKey
          )
        )
      } finally {
        replication?.close()
        if (firstEngine) await firstEngine.stop().catch(() => {})
        if (secondEngine) await secondEngine.stop().catch(() => {})
        fs.rmSync(isolationTmpDir, { recursive: true, force: true })
      }
    })

    it('merges messages from multiple writer cores in one channel', async () => {
      const mergeTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-channel-merge-test-')
      )
      const sourceDataPath = path.join(mergeTmpDir, 'source')
      const joinDataPath = path.join(mergeTmpDir, 'joiner')
      const channelName = `merge-${uid}`
      let sourceEngine
      let joinEngine
      let replication

      try {
        sourceEngine = new MostBoxEngine({
          dataPath: sourceDataPath,
          disableNetwork: true,
        })
        joinEngine = new MostBoxEngine({
          dataPath: joinDataPath,
          disableNetwork: true,
        })
        await sourceEngine.start()
        await joinEngine.start()

        const created = await sourceEngine.createChannel(channelName)
        await sendTestMessage(sourceEngine, created.channelKey, 'from source')

        const joined = await joinEngine.joinChannel(channelName)
        await sendTestMessage(joinEngine, joined.channelKey, 'from joiner')
        await sourceEngine.joinChannel(channelName)

        replication = sourceEngine.replicateWith(joinEngine)
        await waitForChannelMessage(
          joinEngine,
          joined.channelKey,
          'from source'
        )
        await waitForChannelMessage(
          sourceEngine,
          created.channelKey,
          'from joiner'
        )

        const messages = await sourceEngine.getChannelMessages(
          created.channelKey
        )
        assert.deepStrictEqual(
          messages.map(message => message.content),
          ['from source', 'from joiner']
        )
      } finally {
        replication?.close()
        if (sourceEngine) await sourceEngine.stop().catch(() => {})
        if (joinEngine) await joinEngine.stop().catch(() => {})
        fs.rmSync(mergeTmpDir, { recursive: true, force: true })
      }
    })

    it('reopens persisted remote channel cores after restart', async () => {
      const restartTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-remote-core-restart-')
      )
      const sourceDataPath = path.join(restartTmpDir, 'source')
      const joinDataPath = path.join(restartTmpDir, 'joiner')
      const channelName = `hist-${uid}`
      let sourceEngine
      let joinEngine
      let replication

      try {
        sourceEngine = new MostBoxEngine({
          dataPath: sourceDataPath,
          disableNetwork: true,
        })
        joinEngine = new MostBoxEngine({
          dataPath: joinDataPath,
          disableNetwork: true,
        })
        await sourceEngine.start()
        await joinEngine.start()

        await sourceEngine.createChannel(channelName)
        await sendTestMessage(
          sourceEngine,
          channelName,
          'before joiner restart',
          { authorName: 'Source' }
        )
        await joinEngine.joinChannel(channelName)
        replication = sourceEngine.replicateWith(joinEngine)
        await waitForChannelMessage(
          joinEngine,
          channelName,
          'before joiner restart'
        )

        replication.close()
        replication = null
        await joinEngine.stop()
        joinEngine = new MostBoxEngine({
          dataPath: joinDataPath,
          disableNetwork: true,
        })
        await joinEngine.start()

        const messages = await joinEngine.getChannelMessages(channelName)
        assert.ok(
          messages.some(message => message.content === 'before joiner restart')
        )
      } finally {
        replication?.close()
        if (sourceEngine) await sourceEngine.stop().catch(() => {})
        if (joinEngine) await joinEngine.stop().catch(() => {})
        fs.rmSync(restartTmpDir, { recursive: true, force: true })
      }
    })

    it('keeps a joined channel writable after restart', async () => {
      const restartTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-join-restart-test-')
      )
      const restartDataPath = path.join(restartTmpDir, 'data')
      fs.mkdirSync(restartDataPath, { recursive: true })
      const channelName = `join-restart-${uid}`
      await engine.createChannel(channelName)
      let joinedKey
      let joinedWriterKey
      let joinEngine = new MostBoxEngine({
        dataPath: restartDataPath,
        disableNetwork: true,
      })

      try {
        await joinEngine.start()
        const joined = await joinEngine.joinChannel(channelName)
        joinedKey = joined.key
        joinedWriterKey = joined.localWriterCoreKey
        await sendTestMessage(joinEngine, channelName, 'before restart', {
          authorName: 'Joiner',
        })
        await joinEngine.stop()

        joinEngine = new MostBoxEngine({
          dataPath: restartDataPath,
          disableNetwork: true,
        })
        await joinEngine.start()
        const channels = joinEngine.listChannels()
        const channel = channels.find(c => c.name === channelName)

        assert.ok(channel)
        assert.strictEqual(channel.channelKey, joinedKey)
        assert.strictEqual(channel.localWriterCoreKey, joinedWriterKey)

        await sendTestMessage(joinEngine, channelName, 'after restart', {
          authorName: 'Joiner',
        })

        const messages = await joinEngine.getChannelMessages(channelName)
        assert.deepStrictEqual(
          messages.map(message => message.content),
          ['before restart', 'after restart']
        )
      } finally {
        await joinEngine.stop().catch(() => {})
        fs.rmSync(restartTmpDir, { recursive: true, force: true })
      }
    })

    it('recovers a joined channel whose local writer metadata points at a remote core', async () => {
      const restartTmpDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'most-join-readonly-writer-test-')
      )
      const restartDataPath = path.join(restartTmpDir, 'data')
      fs.mkdirSync(restartDataPath, { recursive: true })
      const channelName = `join-readonly-${uid}`
      const created = await engine.createChannel(channelName)
      let joinedWriterKey
      let joinEngine = new MostBoxEngine({
        dataPath: restartDataPath,
        disableNetwork: true,
      })

      try {
        await joinEngine.start()
        const joined = await joinEngine.joinChannel(channelName)
        joinedWriterKey = joined.localWriterCoreKey
        await joinEngine.stop()

        const metadataPath = path.join(restartDataPath, 'channels.json')
        const metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf-8'))
        const channel = metadata.find(item => item.channelId === channelName)
        channel.localWriterCoreKey = created.localWriterCoreKey
        fs.writeFileSync(metadataPath, JSON.stringify(metadata, null, 2))

        joinEngine = new MostBoxEngine({
          dataPath: restartDataPath,
          disableNetwork: true,
        })
        await joinEngine.start()

        const message = await sendTestMessage(
          joinEngine,
          channelName,
          'after readonly metadata',
          { authorName: 'Joiner' }
        )
        assert.strictEqual(message.content, 'after readonly metadata')

        const channels = joinEngine.listChannels()
        const recovered = channels.find(item => item.name === channelName)
        assert.ok(recovered)
        assert.strictEqual(recovered.localWriterCoreKey, joinedWriterKey)
        assert.notStrictEqual(
          recovered.localWriterCoreKey,
          created.localWriterCoreKey
        )
        assert.ok(recovered.writerCoreKeys.includes(created.localWriterCoreKey))

        const messages = await joinEngine.getChannelMessages(channelName)
        assert.ok(
          messages.some(item => item.content === 'after readonly metadata')
        )
      } finally {
        await joinEngine.stop().catch(() => {})
        fs.rmSync(restartTmpDir, { recursive: true, force: true })
      }
    })
  })
})
