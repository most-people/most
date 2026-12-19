// v2/writer-core.json: the writer core the engine opens (channel-keys.md §6.1)
// has the vector's core key and discovery key, on desktop and in the mobile
// core's key derivation.
import { it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import b4a from 'b4a'
import { channelWriterKeyPair } from '../../src/core/channelKeysV2.js'
import { channelWriterKeyPair as mobileWriterKeyPair } from '../../../app/backend/channel-keys-v2.mjs'

const require = createRequire(import.meta.url)
const Corestore = require('corestore')
const read = name =>
  JSON.parse(
    fs.readFileSync(
      new URL(`../../../docs/protocol/vectors/v2/${name}`, import.meta.url),
      'utf8'
    )
  )
const { nodeSecret } = read('channel.json')
const { cases } = read('writer-core.json')

it('opens writer cores with the vector core keys and discovery keys', async t => {
  assert.ok(cases.length > 0)
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-writer-core-'))
  const store = new Corestore(directory)
  t.after(async () => {
    await store.close()
    fs.rmSync(directory, { recursive: true, force: true })
  })
  const secret = b4a.from(nodeSecret, 'hex')
  for (const vector of cases) {
    for (const derive of [channelWriterKeyPair, mobileWriterKeyPair]) {
      const keyPair = derive(secret, vector.channelId, vector.generation)
      assert.equal(
        b4a.toString(keyPair.publicKey, 'hex'),
        vector.writerPublicKey
      )
    }
    const keyPair = channelWriterKeyPair(
      secret,
      vector.channelId,
      vector.generation
    )
    const core = store.namespace(`channel-${vector.channelId}`).get({
      keyPair,
      manifest: { version: 1, signers: [{ publicKey: keyPair.publicKey }] },
    })
    await core.ready()
    assert.equal(b4a.toString(core.key, 'hex'), vector.coreKey)
    assert.equal(b4a.toString(core.discoveryKey, 'hex'), vector.discoveryKey)
    await core.close()
  }
})
