// Messages replicate over the data swarm, not the chat connection. A node
// whose first lookups of a channel's data topic miss (a real network can
// lose the race with an announce) must keep looking it up after a chat
// connection exists, or the history it learns about over chat never arrives
// (docs/protocol/v2/discovery.md §4). Found across three machines in
// scripts/chat-chaos-net.js C5.
import { it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import b4a from 'b4a'
import createTestnet from 'hyperdht/testnet.js'
import { MostBoxEngine } from '../../src/index.js'
import {
  channelTopics,
  resolveChannelHandle,
} from '../../src/core/channelKeysV2.js'
import { sendTestMessage } from '../helpers/signedMessage.js'

const DHT = createRequire(createRequire(import.meta.url).resolve('hyperswarm'))(
  'hyperdht'
)
const CHANNEL = 'data-topic-room'
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

it(
  'finds the data topic after a chat connection when the first lookups missed',
  { timeout: 60000 },
  async t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-data-topic-'))
    const testnet = await createTestnet(3)
    const replicationTopic = channelTopics(
      resolveChannelHandle(CHANNEL).key
    ).replication
    const original = {
      announce: DHT.prototype.announce,
      lookup: DHT.prototype.lookup,
    }
    const nodes = []
    t.after(async () => {
      Object.assign(DHT.prototype, original)
      await Promise.allSettled(nodes.map(node => node.stop()))
      await testnet.destroy()
      fs.rmSync(directory, { recursive: true, force: true })
    })

    // A never finds anyone on the data topic itself, and B's queries of it
    // (announce returns peers too) find nobody for its first 3 seconds;
    // announces still land and the chat topic is untouched.
    const firstDhts = new Set()
    let joinedAt = 0
    for (const method of ['announce', 'lookup']) {
      DHT.prototype[method] = function (topic, ...rest) {
        const query = original[method].call(this, topic, ...rest)
        if (!b4a.equals(topic, replicationTopic)) return query
        if (!joinedAt) firstDhts.add(this)
        const blind = firstDhts.has(this) || Date.now() - joinedAt < 3000
        if (!blind) return query
        return {
          get closestNodes() {
            return query.closestNodes
          },
          destroy: () => query.destroy(),
          async *[Symbol.asyncIterator]() {
            for await (const data of query) yield { ...data, peers: [] }
          },
        }
      }
    }

    const a = new MostBoxEngine({
      dataPath: path.join(directory, 'a'),
      bootstrap: testnet.bootstrap,
    })
    await a.start()
    nodes.push(a)
    await a.createChannel(CHANNEL, 'public')
    await sendTestMessage(a, CHANNEL, 'written before b joined')

    const b = new MostBoxEngine({
      dataPath: path.join(directory, 'b'),
      bootstrap: testnet.bootstrap,
    })
    await b.start()
    nodes.push(b)
    joinedAt = Date.now()
    await b.createChannel(CHANNEL, 'public')

    const deadline = Date.now() + 25000
    let contents = []
    while (Date.now() < deadline) {
      contents = (await b.getChannelMessages(CHANNEL)).map(m => m.content)
      if (contents.includes('written before b joined')) break
      await sleep(250)
    }
    assert.ok(
      contents.includes('written before b joined'),
      `b never received the message (${Date.now() - joinedAt} ms)`
    )
  }
)
