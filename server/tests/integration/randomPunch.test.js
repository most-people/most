import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { it } from 'node:test'
import createTestnet from 'hyperdht/testnet.js'
import { MostBoxEngine } from '../../src/index.js'

const dhtRequire = createRequire(
  createRequire(import.meta.url).resolve('hyperswarm')
)
const Server = createRequire(dhtRequire.resolve('hyperdht'))('./lib/server.js')

it('lets several peers on cellular punch to one computer at once', async t => {
  const dataPath = fs.mkdtempSync(path.join(os.tmpdir(), 'most-punch-'))
  const testnet = await createTestnet(3)
  const node = new MostBoxEngine({ dataPath, bootstrap: testnet.bootstrap })
  const dhts = new Set()
  const listen = Server.prototype.listen
  Server.prototype.listen = function (...args) {
    dhts.add(this.dht)
    return listen.apply(this, args)
  }
  t.after(async () => {
    Server.prototype.listen = listen
    await node.stop()
    await testnet.destroy()
    fs.rmSync(dataPath, { recursive: true, force: true })
  })
  await node.start()
  await node.createChannel('punch-room', 'public')

  assert.equal(dhts.size, 2, 'file and chat swarm')
  for (const dht of dhts) {
    // Private HyperDHT fields: this fails if an upgrade renames them.
    assert.equal(dht._randomPunchInterval, 1000)
    assert.equal(dht._randomPunchLimit, 3)
  }
})
