import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, it } from 'node:test'

import {
  getChannelConfigPath,
  getChannelsMetadataPath,
  loadChannelConfig,
  loadChannelsMetadata,
  serializeChannelsMetadata,
} from '../../src/node/channelMetadata.js'
import {
  channelIdFromKey,
  encodeChannelCredential,
} from '../../src/core/channelKeysV2.js'

function withTempDir(run) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-channels-'))
  try {
    return run(directory)
  } finally {
    fs.rmSync(directory, { recursive: true, force: true })
  }
}

describe('channel metadata', () => {
  it('uses stable metadata paths and empty fallbacks', () => {
    withTempDir(directory => {
      assert.equal(
        getChannelsMetadataPath(directory),
        path.join(directory, 'channels.json')
      )
      assert.equal(
        getChannelConfigPath(directory),
        path.join(directory, 'channel-config.json')
      )
      assert.deepEqual(loadChannelsMetadata(directory), [])
      assert.deepEqual(loadChannelConfig(directory), {})
    })
  })

  it('loads v2 records and keeps the others aside instead of dropping them', () => {
    withTempDir(directory => {
      const v2Key = Buffer.alloc(32, 7)
      fs.writeFileSync(
        getChannelsMetadataPath(directory),
        JSON.stringify([
          {
            channelId: 'team-room',
            channelKey: 'team-room',
            localWriterCoreKey: 'local-core',
            writerCoreKeys: ['remote-core'],
          },
          {
            channelId: encodeChannelCredential(v2Key),
            channelKey: channelIdFromKey(v2Key),
            secretKey: v2Key.toString('hex'),
            kind: 'private',
            writerGeneration: 2,
            localWriterCoreKey: 'v2-core',
            writerCoreKeys: [' v2-core ', 'v2-core', ''],
          },
          {
            channelId: 'mismatch',
            channelKey: 'f'.repeat(64),
            secretKey: v2Key.toString('hex'),
          },
          null,
        ])
      )

      assert.deepEqual(loadChannelsMetadata(directory), [
        {
          channelId: encodeChannelCredential(v2Key),
          channelKey: channelIdFromKey(v2Key),
          name: encodeChannelCredential(v2Key),
          secretKey: v2Key.toString('hex'),
          kind: 'private',
          writerGeneration: 2,
          localWriterCoreKey: 'v2-core',
          writerCoreKeys: ['v2-core'],
        },
      ])
      const sidePath = path.join(directory, 'channels-unrecognized.json')
      const kept = JSON.parse(fs.readFileSync(sidePath, 'utf8'))
      assert.deepEqual(
        kept.map(record => record?.channelId ?? null),
        ['team-room', 'mismatch', null]
      )
      // Loading again does not copy the same records twice.
      loadChannelsMetadata(directory)
      assert.equal(JSON.parse(fs.readFileSync(sidePath, 'utf8')).length, 3)
    })
  })

  it('serializes only the stable channel fields', () => {
    const serialized = serializeChannelsMetadata([
      {
        channelId: 'team-room',
        channelKey: 'a'.repeat(64),
        secretKey: 'b'.repeat(64),
        kind: 'public',
        type: 'group',
        createdAt: '2026-08-31T00:00:00.000Z',
        writerGeneration: 1,
        localWriterCoreKey: 'local-core',
        writerCoreKeys: ['remote-core', 'remote-core'],
        members: 'invalid',
        runtimeOnly: true,
      },
    ])

    assert.deepEqual(JSON.parse(serialized), [
      {
        channelId: 'team-room',
        channelKey: 'a'.repeat(64),
        name: 'team-room',
        secretKey: 'b'.repeat(64),
        kind: 'public',
        type: 'group',
        createdAt: '2026-08-31T00:00:00.000Z',
        lastMessageAt: '',
        writerGeneration: 1,
        localWriterCoreKey: 'local-core',
        writerCoreKeys: ['remote-core'],
        members: [],
      },
    ])
  })
})
