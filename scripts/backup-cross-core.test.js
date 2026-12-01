import { it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import Hyperswarm from 'hyperswarm'
import createTestnet from 'hyperdht/testnet.js'
import { MostBoxEngine } from '../server/src/index.js'
import { MobileP2PCore } from '../app/backend/mobile-core.mjs'
import {
  addressOf,
  defaultSigner,
  sendTestMessage,
} from '../server/tests/helpers/signedMessage.js'
import { signedInput } from '../app/backend/signed-message.test-helper.mjs'

const alice = addressOf(defaultSigner)

it(
  'backup v2 restores across desktop and mobile cores',
  { timeout: 120000 },
  async t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-backup-x-'))
    const testnet = await createTestnet(3)
    const nodes = []
    t.after(async () => {
      await Promise.allSettled(nodes.map(node => node.stop()))
      await testnet.destroy()
      fs.rmSync(directory, { recursive: true, force: true })
    })
    const desktopEngine = async name => {
      const engine = new MostBoxEngine({
        dataPath: path.join(directory, name),
        disableNetwork: true,
      })
      await engine.start()
      nodes.push(engine)
      return engine
    }
    const desktopContents = async (engine, channelKey) =>
      (
        await engine.getChannelHistory(channelKey, {
          ownerAddress: alice,
          limit: 100,
        })
      ).messages.map(message => message.content)

    const source = await desktopEngine('desktop-a')
    await source.createChannel('cross-backup', 'public', {
      ownerAddress: alice,
    })
    for (const text of ['d1', 'd2']) {
      await sendTestMessage(source, 'cross-backup', text, {
        ownerAddress: alice,
      })
    }
    const desktopBackup = JSON.parse(
      JSON.stringify(await source.exportUserBackup(alice))
    )
    await source.stop()

    const mobile = new MobileP2PCore({
      storagePath: path.join(directory, 'mobile'),
      createSwarm: options =>
        new Hyperswarm({ ...options, bootstrap: testnet.bootstrap }),
    })
    await mobile.start()
    nodes.push(mobile)
    await assert.rejects(
      mobile.importBackup({
        ownerAddress: '0x' + '1'.repeat(40),
        backup: desktopBackup,
      }),
      /does not match/
    )
    const imported = await mobile.importBackup({
      ownerAddress: alice,
      backup: desktopBackup,
    })
    assert.equal(imported.channelsAdded, 1)
    assert.ok(imported.coreBlocksRestored >= 2)
    assert.equal(imported.coreBlocksRejected, 0)
    assert.equal(imported.entriesVerified, 2)
    assert.equal(imported.entriesUnrestored, 0)
    const mobileContents = async () =>
      (await mobile.getChannelMessages({ channelName: 'cross-backup' })).map(
        message => message.content
      )
    assert.deepEqual(await mobileContents(), ['d1', 'd2'])

    await mobile.sendChannelMessage(
      await signedInput(mobile, { channelName: 'cross-backup', content: 'm1' })
    )
    assert.deepEqual(await mobileContents(), ['d1', 'd2', 'm1'])
    const mobileBackup = JSON.parse(
      JSON.stringify(await mobile.exportBackup({ ownerAddress: alice }))
    )
    assert.equal(mobileBackup.summary.entries, 3)

    const target = await desktopEngine('desktop-b')
    const restored = await target.importUserBackup(alice, mobileBackup)
    assert.equal(restored.channelsAdded, 1)
    assert.equal(restored.coreBlocksRejected, 0)
    assert.equal(restored.entriesRejected, 0)
    const [channelKey] = Object.keys(mobileBackup.cores)
    assert.deepEqual(await desktopContents(target, channelKey), [
      'd1',
      'd2',
      'm1',
    ])
  }
)
