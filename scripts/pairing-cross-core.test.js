// Device pairing between the desktop engine and the mobile built-in core
// (docs/protocol/v2/connection.md §4): the phone pairs with the desktop's
// code, files are offered and received in both directions, the pairing
// survives a restart of the phone, and unpairing reaches the other side.
// Local hyperdht testnet only.
import { it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import Hyperswarm from 'hyperswarm'
import createTestnet from 'hyperdht/testnet.js'
import { MostBoxEngine } from '../server/src/index.js'
import { MobileP2PCore } from '../app/backend/mobile-core.mjs'

async function waitFor(check, description, timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const value = await check()
    if (value) return value
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  assert.fail(`Timed out waiting for ${description}`)
}

it(
  'pairs the desktop engine and the mobile core and sends files both ways',
  { timeout: 240000 },
  async t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-pair-x-'))
    const testnet = await createTestnet(3)
    const bootstrap = testnet.bootstrap
    const nodes = new Set()
    t.after(async () => {
      await Promise.allSettled([...nodes].map(node => node.stop()))
      await testnet.destroy()
      fs.rmSync(directory, { recursive: true, force: true })
    })

    const desktop = new MostBoxEngine({
      dataPath: path.join(directory, 'desktop'),
      bootstrap,
    })
    await desktop.start()
    nodes.add(desktop)
    const startMobile = async () => {
      const mobile = new MobileP2PCore({
        storagePath: path.join(directory, 'mobile'),
        createSwarm: options => new Hyperswarm({ ...options, bootstrap }),
      })
      await mobile.start()
      nodes.add(mobile)
      return mobile
    }
    let mobile = await startMobile()
    const desktopKey = desktop.getNodeId()
    const mobileKey = mobile.getSnapshot().pairing.localPublicKey

    // The desktop shows the code; the phone enters it.
    const { code } = desktop.startPairing({ role: 'host' })
    mobile.startPairing({ role: 'join', code })
    await waitFor(
      () =>
        desktop.getPairing().session.status === 'success' &&
        mobile.getSnapshot().pairing.session.status === 'success',
      'both sides to pair'
    )
    assert.deepEqual(
      desktop.getPairing().devices.map(device => device.publicKey),
      [mobileKey]
    )
    assert.deepEqual(
      mobile.getSnapshot().pairing.devices.map(device => device.publicKey),
      [desktopKey]
    )
    assert.ok((await mobile.pingPairedDevice({ publicKey: desktopKey })) >= 0)
    assert.ok((await desktop.pingPairedDevice(mobileKey)) >= 0)

    // Desktop → phone.
    const fromDesktop = Buffer.from('offered by the desktop engine')
    const desktopPublished = await desktop.publishFile(
      fromDesktop,
      'desktop.txt'
    )
    desktop.sendPairOffer(mobileKey, {
      link: desktopPublished.link,
      size: fromDesktop.length,
    })
    const offerOnPhone = await waitFor(
      () => mobile.getSnapshot().pairing.offers[0],
      'the offer to reach the phone'
    )
    assert.equal(offerOnPhone.fileName, 'desktop.txt')
    assert.equal(offerOnPhone.from, desktopKey)
    const mobileDownload = await mobile.downloadLink({
      link: offerOnPhone.link,
      timeout: 30000,
    })
    assert.deepEqual(fs.readFileSync(mobileDownload.savedPath), fromDesktop)
    mobile.dismissPairOffer({ id: offerOnPhone.id })
    assert.equal(mobile.getSnapshot().pairing.offers.length, 0)

    // Phone → desktop.
    const fromMobile = Buffer.from('offered by the mobile core')
    const mobilePublished = await mobile.publishFile({
      name: 'mobile.txt',
      contentBase64: fromMobile.toString('base64'),
    })
    mobile.sendPairOffer({
      publicKey: desktopKey,
      link: mobilePublished.transfer.link,
      size: fromMobile.length,
    })
    const offerOnDesktop = await waitFor(
      () => desktop.getPairing().offers[0],
      'the offer to reach the desktop'
    )
    assert.equal(offerOnDesktop.fileName, 'mobile.txt')
    const desktopDownload = await desktop.downloadFile(
      offerOnDesktop.link,
      null,
      { timeout: 30000 }
    )
    assert.equal(desktopDownload.localAvailable, true)
    assert.deepEqual(
      (await desktop.readFileRaw(mobilePublished.holding.cid)).buffer,
      fromMobile
    )

    // The phone restarts: both sides dial each other again.
    await mobile.stop()
    nodes.delete(mobile)
    await waitFor(
      () => desktop.getPairing().devices[0].online === false,
      'the desktop to see the phone offline'
    )
    mobile = await startMobile()
    await waitFor(
      () => mobile.getSnapshot().pairing.devices[0]?.online === true,
      'the phone to reconnect'
    )

    // Unpairing on the phone reaches the desktop.
    mobile.unpairDevice({ publicKey: desktopKey })
    await waitFor(
      () => desktop.getPairing().devices.length === 0,
      'the desktop to drop the pairing'
    )
    assert.equal(mobile.getSnapshot().pairing.devices.length, 0)
  }
)
