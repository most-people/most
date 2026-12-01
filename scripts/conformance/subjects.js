// Adapters for the node under test. A third-party node is driven by the
// operator (`operator`); the reference cores (`desktop`, `mobile`) are only
// used to test the tool itself (docs/independent-implementation-design.md §3.4).
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline/promises'
import Hyperswarm from 'hyperswarm'
import { MostBoxEngine } from '../../server/src/index.js'
import { MobileP2PCore } from '../../app/backend/mobile-core.mjs'
import { createSigner } from './signer.js'

/**
 * Every subject implements:
 *   kind, automatic (boolean)
 *   join(handle), sendMessages(handle, texts), readMessages(handle)
 *   download(link), publish(name, bytes) -> link, stop()
 * readMessages may return null when the subject cannot be observed; the case
 * then asks the operator.
 */

export function createOperatorSubject({
  input = process.stdin,
  output = process.stdout,
} = {}) {
  const rl = readline.createInterface({ input, output })
  const say = text => output.write(`${text}\n`)
  return {
    kind: 'operator',
    automatic: false,
    async join(handle) {
      say(`\n[操作] 让被测节点加入公开频道：${handle}`)
      await rl.question('完成后按回车\n')
    },
    async sendMessages(handle, texts) {
      say(`\n[操作] 在被测节点的频道 ${handle} 中按顺序发送以下消息：`)
      for (const text of texts) say(`  ${text}`)
      await rl.question('全部发送后按回车\n')
    },
    async readMessages() {
      return null
    },
    async confirm(question) {
      const answer = await rl.question(`${question} [y/n]\n`)
      return /^y(es)?$/i.test(answer.trim())
    },
    async download(link) {
      say(`\n[操作] 让被测节点下载并保持做种：${link}`)
      return this.confirm(
        '被测节点已下载完成、校验通过并在做种？回答后请继续做种，工具接着会停掉发布者，再从你的节点下载（最长 120 秒）'
      )
    },
    async publish(name) {
      say(`\n[操作] 在被测节点发布任意一个文件（建议命名 ${name}）`)
      return (await rl.question('粘贴被测节点给出的 most:// 链接：\n')).trim()
    },
    async stop() {
      rl.close()
    },
  }
}

async function waitUntil(check, timeoutMs, intervalMs = 250) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await check()) return true
    await new Promise(resolve => setTimeout(resolve, intervalMs))
  }
  return false
}

export async function createDesktopSubject({ dataPath, bootstrap }) {
  const engine = new MostBoxEngine({ dataPath, bootstrap })
  await engine.start()
  const signer = await createSigner()
  return {
    kind: 'desktop-reference',
    automatic: true,
    engine,
    async join(handle) {
      await engine.createChannel(handle, 'public', {
        ownerAddress: signer.address,
      })
    },
    async sendMessages(handle, texts) {
      const channelId = engine.resolveChannelKey(handle, {
        ownerAddress: signer.address,
      })
      for (const text of texts) {
        await engine.sendMessage(handle, signer.message(channelId, text), {
          ownerAddress: signer.address,
        })
      }
    },
    async readMessages(handle) {
      const messages = await engine.getChannelMessages(handle, {
        ownerAddress: signer.address,
        limit: 1000,
      })
      return messages.map(message => message.content)
    },
    async download(link, timeout = 120000) {
      const result = await engine.downloadFile(link, null, { timeout })
      return result?.localAvailable === true
    },
    async publish(name, bytes) {
      const published = await engine.publishFile(bytes, name)
      return `most://${published.cid}?filename=${encodeURIComponent(name)}`
    },
    async stop() {
      await engine.stop()
    },
  }
}

export async function createMobileSubject({ storagePath, bootstrap }) {
  fs.mkdirSync(storagePath, { recursive: true })
  const core = new MobileP2PCore({
    storagePath,
    createSwarm: options => new Hyperswarm({ ...options, bootstrap }),
  })
  await core.start()
  const signer = await createSigner()
  const channelKeyOf = handle =>
    core.listChannels().find(channel => channel.channelId === handle)
      ?.channelKey
  return {
    kind: 'mobile-reference',
    automatic: true,
    async join(handle) {
      await core.createChannel({ name: handle, type: 'public' })
    },
    async sendMessages(handle, texts) {
      for (const text of texts) {
        await core.sendChannelMessage({
          channelName: handle,
          signed: signer.message(channelKeyOf(handle), text),
        })
      }
    },
    async readMessages(handle) {
      const messages = await core.getChannelMessages({ channelName: handle })
      return messages.map(message => message.content)
    },
    async download(link, timeout = 120000) {
      const result = await core.downloadLink({ link, timeout })
      return Boolean(result?.holding?.cid)
    },
    async publish(name, bytes) {
      const published = await core.publishFile({
        name,
        contentBase64: bytes.toString('base64'),
      })
      return published.transfer.link
    },
    async stop() {
      await core.stop()
    },
  }
}

export { waitUntil }

export function subjectDir(root, name) {
  const directory = path.join(root, name)
  fs.mkdirSync(directory, { recursive: true })
  return directory
}
