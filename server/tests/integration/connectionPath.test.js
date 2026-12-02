import { it } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import createTestnet from 'hyperdht/testnet.js'
import { MostBoxEngine } from '../../src/index.js'
import {
  connectionPath,
  countConnectionPaths,
  logConnectionPath,
} from '../../src/core/connectionPath.js'

it('counts and logs recorded connection paths', () => {
  const conns = [
    { mostPath: 'lan' },
    { mostPath: 'relay' },
    { mostPath: 'relay' },
    {},
    { mostPath: 'bogus' },
  ]
  assert.equal(connectionPath(conns[0]), 'lan')
  assert.equal(connectionPath(conns[3]), 'unknown')
  assert.deepEqual(countConnectionPaths(conns), {
    open: 0,
    lan: 1,
    holepunch: 0,
    direct: 0,
    relay: 2,
    unknown: 2,
  })

  const conn = Object.assign(new EventEmitter(), {
    mostPath: 'relay',
    remotePublicKey: Buffer.alloc(32, 0xab),
  })
  const lines = []
  logConnectionPath(conn, 'File', line => lines.push(line))
  conn.mostPath = 'holepunch'
  conn.emit('most-path', { path: 'holepunch', from: 'relay' })
  assert.deepEqual(lines, [
    '[MostBox] File peer abababab connected via relay',
    '[MostBox] File peer abababab path relay -> holepunch',
  ])
})

// The HyperDHT runtime patch (scripts/patch-hyperdht-runtime.mjs) labels
// every connection; on one machine the peers find each other over the LAN.
it('labels every live connection of a file transfer', async t => {
  const testnet = await createTestnet(3)
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-conn-path-'))
  const engines = []
  t.after(async () => {
    await Promise.allSettled(engines.map(engine => engine.stop()))
    await testnet.destroy()
    fs.rmSync(directory, { recursive: true, force: true })
  })
  const start = async name => {
    const engine = new MostBoxEngine({
      dataPath: path.join(directory, name),
      bootstrap: testnet.bootstrap,
    })
    engines.push(engine)
    await engine.start()
    return engine
  }
  const content = Buffer.from('path label')
  const publisher = await start('publisher')
  const { link } = await publisher.publishFile(content, 'path.txt')
  const downloader = await start('downloader')
  await downloader.downloadFile(link, null, { timeout: 20000 })

  for (const engine of engines) {
    const { peers, paths } = engine.getNetworkStatus()
    assert.ok(peers > 0)
    const total = Object.values(paths).reduce((sum, n) => sum + n, 0)
    assert.equal(total, peers)
    assert.equal(paths.unknown, 0, JSON.stringify(paths))
  }
})
