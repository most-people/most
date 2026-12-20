// Quick send between the desktop engine and the mobile built-in core
// (docs/protocol/v2/chat.md §8.4): one account signed in on both. Text and a
// small file cross in both directions; files are fetched by themselves and
// checked by CID; a deletion on one side removes the item on the other.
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
import { chatAccountFromSeed } from '../server/src/utils/chatIdentity.js'

const ADDRESS = `0x${'ab'.repeat(20)}`
const { syncKey } = chatAccountFromSeed(`0x${'7d'.repeat(32)}`)

async function waitFor(check, description, timeoutMs = 90000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const value = await check()
    if (value) return value
    await new Promise(resolve => setTimeout(resolve, 200))
  }
  assert.fail(`Timed out waiting for ${description}`)
}

it(
  'desktop engine and mobile core quick send text and files to each other',
  { timeout: 240000 },
  async t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-qs-x-'))
    const testnet = await createTestnet(3)
    const bootstrap = testnet.bootstrap
    const nodes = []
    t.after(async () => {
      await Promise.allSettled(nodes.map(node => node.stop()))
      await testnet.destroy()
      fs.rmSync(directory, { recursive: true, force: true })
    })

    const desktop = new MostBoxEngine({
      dataPath: path.join(directory, 'desktop'),
      bootstrap,
    })
    await desktop.start()
    nodes.push(desktop)
    const startMobile = async () => {
      const core = new MobileP2PCore({
        storagePath: path.join(directory, 'mobile'),
        createSwarm: options => new Hyperswarm({ ...options, bootstrap }),
      })
      await core.start()
      nodes.push(core)
      return core
    }
    let mobile = await startMobile()
    await desktop.registerAccountSync(ADDRESS, syncKey)
    await mobile.registerAccountSync({ address: ADDRESS, syncKey })
    const phoneItems = () =>
      mobile.listQuickSend({ address: ADDRESS }).items || []

    // Desktop → phone: text, then a small file fetched by itself.
    const text = await desktop.sendQuickSend(ADDRESS, { text: 'to my phone' })
    const onPhone = await waitFor(
      () => phoneItems().find(item => item.id === text.id),
      'the desktop text to reach the phone'
    )
    assert.equal(onPhone.text, 'to my phone')
    assert.equal(onPhone.mine, false)

    const desktopFile = path.join(directory, 'from-desktop.txt')
    fs.writeFileSync(desktopFile, 'a file quick sent from the desktop')
    const published = await desktop.publishFile(
      desktopFile,
      'from-desktop.txt',
      { ownerAddress: ADDRESS }
    )
    const fileItem = await desktop.sendQuickSend(ADDRESS, {
      cid: published.cid,
    })
    await waitFor(
      () =>
        phoneItems().find(
          item => item.id === fileItem.id && item.localAvailable
        ),
      'the phone to fetch the desktop file'
    )

    // Phone → desktop: text from the phone platform, then a file.
    const phoneText = await mobile.sendQuickSend({
      address: ADDRESS,
      text: 'to my computer',
      platform: 'ios',
    })
    const onDesktop = await waitFor(
      () =>
        desktop
          .listQuickSend(ADDRESS)
          .items.find(item => item.id === phoneText.id),
      'the phone text to reach the desktop'
    )
    assert.equal(onDesktop.from.platform, 'ios')

    const phoneFile = await mobile.publishFile({
      contentBase64: Buffer.from('a file quick sent from the phone').toString(
        'base64'
      ),
      name: 'from-phone.txt',
    })
    const phoneFileItem = await mobile.sendQuickSend({
      address: ADDRESS,
      cid: phoneFile.holding.cid,
      platform: 'android',
    })
    await waitFor(
      () =>
        desktop
          .listQuickSend(ADDRESS)
          .items.find(
            item => item.id === phoneFileItem.id && item.localAvailable
          ),
      'the desktop to fetch the phone file'
    )

    // A deletion on the desktop removes the item on the phone.
    await desktop.deleteQuickSend(ADDRESS, text.id)
    await waitFor(
      () => !phoneItems().some(item => item.id === text.id),
      'the deletion to reach the phone'
    )

    // A received file the phone deletes stays deleted after a restart, even
    // though the restart reports every quick send item again.
    await mobile.deleteHolding({ cid: published.cid })
    await mobile.stop()
    mobile = await startMobile()
    await waitFor(
      () => phoneItems().some(item => item.id === fileItem.id),
      'the restarted phone to list the item'
    )
    await new Promise(resolve => setTimeout(resolve, 3000))
    assert.ok(
      !mobile
        .getSnapshot()
        .holdings.some(
          item => item.cid === published.cid && item.localAvailable === true
        ),
      'the deleted file was fetched again'
    )
  }
)
