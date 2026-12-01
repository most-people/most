// 节点退出演练（本地，docs/data-custody-design.md 阶段 3 的最小自动化版本）：
// 只用本地自建的 DHT 引导节点（经 `bootstrap` 配置，模拟第三方引导，不连上游），
// 节点 A 永久消失且数据目录被删除，用户只凭自己保存的备份在节点 B 恢复；
// 从未见过 A 的新成员 C 经真实 Hyperswarm 发现 B 并取得完整历史，B、C 继续收发。
import { it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import createTestnet from 'hyperdht/testnet.js'
import { MostBoxEngine } from '../server/src/index.js'
import {
  addressOf,
  defaultSigner,
  sendTestMessage,
} from '../server/tests/helpers/signedMessage.js'
import { Wallet } from 'ethers'

const alice = addressOf(defaultSigner)
const carolSigner = Wallet.createRandom()
const carol = addressOf(carolSigner)
const CHANNEL = 'exit-drill-room'

async function waitFor(check, description, timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await check()) return
    await new Promise(resolve => setTimeout(resolve, 200))
  }
  assert.fail(`Timed out waiting for ${description}`)
}

it(
  'a group survives the permanent loss of its node through a user-held backup',
  { timeout: 180000 },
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
    const contents = async (engine, owner) =>
      (
        await engine.getChannelMessages(CHANNEL, {
          ownerAddress: owner,
          limit: 1000,
        })
      ).map(message => message.content)

    // 1. Node A hosts the group; the user saves a backup to their own device.
    const nodeA = await startNode('node-a')
    await nodeA.createChannel(CHANNEL, 'public', { ownerAddress: alice })
    for (const text of ['a1', 'a2', 'a3']) {
      await sendTestMessage(nodeA, CHANNEL, text, { ownerAddress: alice })
    }
    const userFile = path.join(directory, 'user-device-backup.json')
    fs.writeFileSync(
      userFile,
      JSON.stringify(await nodeA.exportUserBackup(alice))
    )

    // 2. Node A disappears for good: stopped and its data directory deleted.
    await nodeA.stop()
    nodes.splice(nodes.indexOf(nodeA), 1)
    fs.rmSync(path.join(directory, 'node-a'), { recursive: true, force: true })

    // 3. The user restores on a fresh node B from the file alone.
    const nodeB = await startNode('node-b')
    const restored = await nodeB.importUserBackup(
      alice,
      JSON.parse(fs.readFileSync(userFile, 'utf8'))
    )
    assert.equal(restored.coreBlocksRejected, 0)
    assert.equal(restored.entriesRejected, 0)
    assert.deepEqual(await contents(nodeB, alice), ['a1', 'a2', 'a3'])

    // 4. A newcomer that never met A finds B over the DHT and gets the history.
    const nodeC = await startNode('node-c')
    await nodeC.createChannel(CHANNEL, 'public', { ownerAddress: carol })
    await waitFor(
      async () => (await contents(nodeC, carol)).includes('a3'),
      'the newcomer to receive the restored history'
    )
    assert.deepEqual(await contents(nodeC, carol), ['a1', 'a2', 'a3'])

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
      'the newcomer to receive the restorer message'
    )
  }
)
