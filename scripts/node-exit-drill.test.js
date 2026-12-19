// 节点退出演练（本地最小自动化版本）：只用本地自建的 DHT 引导节点（经 `bootstrap`
// 配置，模拟第三方引导，不连上游）。用户在节点 A 与自己的另一台设备 D 上登录同一账号；
// A 永久消失且数据目录被删除后，用户在空节点 B 上只登录，群与历史从 D 经账号同步回来；
// D 随后下线，从未见过 A、D 的新成员 C 仍能经真实 Hyperswarm 从 B 取得完整历史并继续收发。
import { it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import createTestnet from 'hyperdht/testnet.js'
import { MostBoxEngine } from '../server/src/index.js'
import { chatAccountFromSeed } from '../server/src/utils/chatIdentity.js'
import {
  addressOf,
  defaultSigner,
  sendTestMessage,
} from '../server/tests/helpers/signedMessage.js'
import { Wallet } from 'ethers'

const alice = addressOf(defaultSigner)
const { syncKey } = chatAccountFromSeed(`0x${'5a'.repeat(32)}`)
const carolSigner = Wallet.createRandom()
const carol = addressOf(carolSigner)
const CHANNEL = 'exit-drill-room'

async function waitFor(check, description, timeoutMs = 90000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await check()) return
    await new Promise(resolve => setTimeout(resolve, 200))
  }
  assert.fail(`Timed out waiting for ${description}`)
}

it(
  'a group survives the permanent loss of its node through another signed-in device',
  { timeout: 300000 },
  async t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-exit-drill-'))
    const testnet = await createTestnet(3)
    const nodes = []
    t.after(async () => {
      await Promise.allSettled(nodes.map(node => node.stop()))
      await testnet.destroy()
      fs.rmSync(directory, { recursive: true, force: true })
    })
    const startNode = async name => {
      const engine = new MostBoxEngine({
        dataPath: path.join(directory, name),
        bootstrap: testnet.bootstrap,
      })
      await engine.start()
      nodes.push(engine)
      return engine
    }
    const stopNode = async (engine, name) => {
      await engine.stop()
      nodes.splice(nodes.indexOf(engine), 1)
      fs.rmSync(path.join(directory, name), { recursive: true, force: true })
    }
    const contents = async (engine, owner) => {
      try {
        return (
          await engine.getChannelMessages(CHANNEL, {
            ownerAddress: owner,
            limit: 1000,
          })
        ).map(message => message.content)
      } catch {
        return []
      }
    }
    const hasAll = (texts, expected) => expected.every(t => texts.includes(t))
    const sent = ['a1', 'a2', 'a3']

    // 1. Node A hosts the group; alice is also signed in on her device D.
    const nodeA = await startNode('node-a')
    await nodeA.registerAccountSync(alice, syncKey)
    await nodeA.createChannel(CHANNEL, 'public', { ownerAddress: alice })
    for (const text of sent) {
      await sendTestMessage(nodeA, CHANNEL, text, { ownerAddress: alice })
    }
    const deviceD = await startNode('device-d')
    await deviceD.registerAccountSync(alice, syncKey)
    await waitFor(
      async () => hasAll(await contents(deviceD, alice), sent),
      'device D to join the group through account sync and hold its history'
    )

    // 2. Node A disappears for good: stopped and its data directory deleted.
    await stopNode(nodeA, 'node-a')

    // 3. On a fresh node B alice only signs in; nothing is imported.
    const nodeB = await startNode('node-b')
    await nodeB.registerAccountSync(alice, syncKey)
    await waitFor(
      async () => hasAll(await contents(nodeB, alice), sent),
      'node B to get the group and its history from device D'
    )

    // 4. D goes offline too; a newcomer that never met A or D gets it from B.
    await stopNode(deviceD, 'device-d')
    const nodeC = await startNode('node-c')
    await nodeC.createChannel(CHANNEL, 'public', { ownerAddress: carol })
    await waitFor(
      async () => hasAll(await contents(nodeC, carol), sent),
      'the newcomer to receive the history from node B'
    )

    // 5. The group keeps talking both ways.
    await sendTestMessage(nodeC, CHANNEL, 'c1', {
      ownerAddress: carol,
      signer: carolSigner,
    })
    await sendTestMessage(nodeB, CHANNEL, 'b1', { ownerAddress: alice })
    await waitFor(
      async () => (await contents(nodeB, alice)).includes('c1'),
      'node B to receive the newcomer message'
    )
    await waitFor(
      async () => (await contents(nodeC, carol)).includes('b1'),
      'the newcomer to receive the message from node B'
    )
  }
)
