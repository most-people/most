import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import {
  EXPORT_MIN_AGE,
  MAX_EXPORT_BYTES,
  getExpiredExports,
  getInternalHoldingCleanupPaths,
  getStrayDownloadPaths,
  isPathInsideDirectory,
  removeHoldingRecord,
} from './holding-records.mjs'

const VALID_CID = 'bafkreifzjut3te2nhyekklss27nh3k72ysco7y32koao5eei66wof36n5e'

describe('mobile holding deletion records', () => {
  it('only schedules app-internal downloaded holding copies for deletion', () => {
    const storagePath = '/data/user/0/box.most/files/mostbox-core'
    const downloadPath = path.posix.join(storagePath, 'downloads')
    const internalCopy = path.posix.join(downloadPath, 'hello.txt')

    assert.deepEqual(
      getInternalHoldingCleanupPaths(
        {
          localPath: internalCopy,
          downloadPath,
        },
        path.posix
      ),
      [internalCopy]
    )

    assert.deepEqual(
      getInternalHoldingCleanupPaths(
        {
          localPath: '/storage/emulated/0/Download/hello.txt',
          downloadPath,
        },
        path.posix
      ),
      []
    )

    assert.deepEqual(
      getInternalHoldingCleanupPaths(
        {
          localPath: `${downloadPath}-saved/hello.txt`,
          downloadPath,
        },
        path.posix
      ),
      []
    )

    assert.deepEqual(
      getInternalHoldingCleanupPaths(
        {
          localPath: downloadPath,
          downloadPath,
        },
        path.posix
      ),
      []
    )
  })

  it('compares Windows-style paths case-insensitively for local tests', () => {
    assert.equal(
      isPathInsideDirectory(
        'C:\\Users\\alice\\AppData\\MostBox\\downloads\\hello.txt',
        'c:\\users\\alice\\appdata\\mostbox\\downloads',
        path.win32
      ),
      true
    )

    assert.equal(
      isPathInsideDirectory(
        'C:\\Users\\alice\\AppData\\MostBox\\downloads-old\\hello.txt',
        'c:\\users\\alice\\appdata\\mostbox\\downloads',
        path.win32
      ),
      false
    )
  })

  it('removes only the target CID so the same link can be downloaded again', () => {
    const otherCid =
      'bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku'
    const holdings = [
      {
        cid: VALID_CID,
        fileName: 'hello.txt',
        size: 11,
        topic: 'topic-a',
        driveName: 'drive-topic-a',
        source: 'downloaded',
      },
      {
        cid: otherCid,
        fileName: 'empty.txt',
        size: 0,
        topic: 'topic-b',
        driveName: 'drive-topic-b',
        source: 'published',
      },
    ]

    const result = removeHoldingRecord(holdings, VALID_CID)
    assert.equal(result.removed, true)
    assert.deepEqual(
      result.holdings.map(holding => holding.cid),
      [otherCid]
    )
    assert.equal(
      result.holdings.some(holding => holding.cid === VALID_CID),
      false
    )

    const rejoinedHolding = {
      cid: VALID_CID,
      fileName: 'hello.txt',
      size: 11,
      topic: 'topic-a',
      driveName: 'drive-topic-a',
      source: 'downloaded',
    }
    const afterRedownload = [rejoinedHolding, ...result.holdings]

    assert.equal(afterRedownload[0].cid, VALID_CID)
    assert.equal(afterRedownload[0].driveName, 'drive-topic-a')
    assert.equal(afterRedownload[0].topic, 'topic-a')
  })
})

describe('mobile stray downloads', () => {
  it('removes unreferenced files and held resume caches, keeps the rest', () => {
    const downloadPath = '/data/mostbox-core/downloads'
    const otherCid = VALID_CID.replace(/e$/, 'a')
    const holdings = [
      {
        cid: VALID_CID,
        localPath: path.posix.join(downloadPath, 'kept.txt'),
      },
    ]
    assert.deepEqual(
      getStrayDownloadPaths(
        [
          'kept.txt',
          'kept (1).txt',
          `${VALID_CID}.part`,
          `${otherCid}.part`,
          'export.bin.part',
        ],
        holdings,
        downloadPath,
        path.posix
      ),
      [
        path.posix.join(downloadPath, 'kept (1).txt'),
        path.posix.join(downloadPath, `${VALID_CID}.part`),
        path.posix.join(downloadPath, 'export.bin.part'),
      ]
    )
  })

  it('keeps nothing extra when there are no holdings', () => {
    assert.deepEqual(getStrayDownloadPaths(['a.txt'], [], '/d', path.posix), [
      '/d/a.txt',
    ])
  })
})

describe('mobile exported files', () => {
  it('drops the largest old exports first, and only over the limit', () => {
    const now = EXPORT_MIN_AGE * 2
    const exports = new Map([
      ['image', { size: 1000, usedAt: 0 }],
      ['video', { size: MAX_EXPORT_BYTES, usedAt: 0 }],
      ['clip', { size: 5000, usedAt: 0 }],
    ])
    assert.deepEqual(getExpiredExports(exports, now), ['video'])
    exports.delete('video')
    assert.deepEqual(getExpiredExports(exports, now), [])
    // Still being saved or shared.
    exports.set('movie', { size: MAX_EXPORT_BYTES * 4, usedAt: now })
    assert.deepEqual(getExpiredExports(exports, now), ['clip', 'image'])
  })
})
