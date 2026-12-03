import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  exportBackupFiles,
  listBackupFiles,
  restoreBackupFiles,
} from './backupFiles'

describe('backup folder files', () => {
  it('lists single-file CIDs once and skips collections and junk', () => {
    assert.deepEqual(
      listBackupFiles([
        { cid: 'bafya', fileName: 'a.txt' },
        { cid: 'bafya', fileName: 'again.txt' },
        { cid: 'bafyc', kind: 'collection' },
        { cid: '../etc' },
        null,
        { cid: 'bafyb' },
      ]),
      [
        { cid: 'bafya', fileName: 'a.txt' },
        { cid: 'bafyb', fileName: 'bafyb' },
      ]
    )
    assert.deepEqual(listBackupFiles(undefined), [])
  })

  it('counts files it could not read as skipped', async () => {
    const written: string[] = []
    const result = await exportBackupFiles(
      [
        { cid: 'bafya', fileName: 'a' },
        { cid: 'bafyb', fileName: 'b' },
      ],
      async file => {
        if (file.cid === 'bafyb') throw new Error('not held')
        return { uri: `file:///cache/${file.cid}`, size: 7 }
      },
      {
        writeFile: async (cid, uri) => {
          written.push(`${cid}<-${uri}`)
        },
        writeAccount: async () => {},
      }
    )
    assert.deepEqual(result, { included: 1, skipped: 1, bytes: 7 })
    assert.deepEqual(written, ['bafya<-file:///cache/bafya'])
  })

  it('reports restored, present, rejected and missing files', async () => {
    const result = await restoreBackupFiles(
      ['bafya', 'bafyb', 'bafyc', 'bafyd'].map(cid => ({ cid, fileName: cid })),
      {
        readAccount: async () => '',
        fileUri: async cid => (cid === 'bafyd' ? null : `file:///b/${cid}`),
      },
      async file => {
        if (file.cid === 'bafyc') throw new Error('CID mismatch')
        return file.cid === 'bafyb' ? 'present' : 'restored'
      }
    )
    assert.deepEqual(result, {
      restored: 1,
      present: 1,
      rejected: 1,
      missing: 1,
    })
  })
})
