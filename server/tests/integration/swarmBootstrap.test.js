import { test } from 'node:test'
import assert from 'node:assert'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { MostBoxEngine } from '../../src/index.js'
import { createOfflineSwarm } from '../../src/node/offlineSwarm.js'

test('P2P Ping swarms use the configured DHT bootstrap', async t => {
  const dataPath = fs.mkdtempSync(path.join(os.tmpdir(), 'most-bootstrap-'))
  const bootstrap = ['127.0.0.1:49737']
  const pingOptions = []
  const engine = new MostBoxEngine({
    dataPath,
    disableNetwork: true,
    bootstrap,
    createP2PPingSwarm: options => {
      pingOptions.push(options)
      return createOfflineSwarm()
    },
  })
  t.after(async () => {
    await engine.stop()
    fs.rmSync(dataPath, { recursive: true, force: true })
  })

  await engine.start()
  await engine.startP2PPing({ role: 'host' })
  const deadline = Date.now() + 5000
  while (pingOptions.length === 0 && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 20))
  }
  assert.ok(pingOptions.length > 0, 'ping swarm was created')
  for (const options of pingOptions) {
    assert.deepStrictEqual(options.bootstrap, bootstrap)
  }
})
