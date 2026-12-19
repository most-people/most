// Device pairing between two desktop engines on a local DHT testnet
// (docs/protocol/v2/connection.md §4): pair with the code, ping, offer a
// file, download it by the offered link, and reconnect after a restart.
import { it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import createTestnet from 'hyperdht/testnet.js'
import { MostBoxEngine } from '../../src/index.js'

async function waitFor(check, timeout = 30000) {
  const deadline = Date.now() + timeout
  for (;;) {
    const value = await check()
    if (value) return value
    if (Date.now() > deadline) throw new Error('timed out')
    await new Promise(resolve => setTimeout(resolve, 50))
  }
}

it('pairs two engines, sends a file offer and reconnects after restart', async t => {
  const testnet = await createTestnet(3)
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-pairing-'))
  const engines = new Set()
  t.after(async () => {
    await Promise.allSettled([...engines].map(engine => engine.stop()))
    await testnet.destroy()
    fs.rmSync(directory, { recursive: true, force: true })
  })
  const start = async name => {
    const engine = new MostBoxEngine({
      dataPath: path.join(directory, name),
      bootstrap: testnet.bootstrap,
    })
    engines.add(engine)
    await engine.start()
    return engine
  }

  const host = await start('host')
  let join = await start('join')
  const { code } = host.startPairing({ role: 'host' })
  join.startPairing({ role: 'join', code })
  await waitFor(
    () =>
      host.getPairing().session.status === 'success' &&
      join.getPairing().session.status === 'success'
  )
  const hostKey = host.getNodeId()
  const joinKey = join.getNodeId()
  assert.deepEqual(
    host.getPairing().devices.map(device => device.publicKey),
    [joinKey]
  )
  assert.deepEqual(
    join.getPairing().devices.map(device => device.publicKey),
    [hostKey]
  )
  assert.ok((await join.pingPairedDevice(hostKey)) >= 0)

  const content = Buffer.from('sent to a paired device')
  const { link } = await host.publishFile(content, 'paired.txt')
  host.sendPairOffer(joinKey, { link, size: content.length })
  const offer = await waitFor(() => join.getPairing().offers[0])
  assert.equal(offer.link, link)
  assert.equal(offer.fileName, 'paired.txt')
  const result = await join.downloadFile(offer.link, null, { timeout: 20000 })
  assert.equal(result.localAvailable, true)
  join.dismissPairOffer(offer.id)
  assert.equal(join.getPairing().offers.length, 0)

  // The pairing survives a restart: the device dials the other one again.
  await join.stop()
  engines.delete(join)
  await waitFor(() => host.getPairing().devices[0].online === false)
  join = await start('join')
  await waitFor(() => join.getPairing().devices[0]?.online === true)
  await waitFor(() => host.getPairing().devices[0].online === true)

  host.unpairDevice(joinKey)
  await waitFor(() => join.getPairing().devices.length === 0)
  assert.equal(host.getPairing().devices.length, 0)
})
