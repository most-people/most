// A channel member built from upstream libraries only, for the chat-reject
// case: it proves possession of the channel key (chat.md §3), announces its
// own writer core in a hello (§4) and serves that core on the replication
// topic (§5). The core holds one valid signed message and one whose content
// was changed after signing; the node under test must show only the first.
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import Hyperswarm from 'hyperswarm'
import hypercoreCrypto from 'hypercore-crypto'
import {
  channelTopics,
  createChannelProof,
  resolveChannelHandle,
} from '../../server/src/core/channelKeysV2.js'
import { createSigner } from './signer.js'

const require = createRequire(import.meta.url)
const Corestore = require('corestore')

export async function startRogueWriter({ handle, bootstrap, valid, forged }) {
  const resolved = resolveChannelHandle(handle)
  const channelId = resolved.channelKey
  const topics = channelTopics(resolved.key)
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-rogue-'))
  const store = new Corestore(directory)
  const keyPair = hypercoreCrypto.keyPair()
  const core = store.get({
    keyPair,
    manifest: { version: 1, signers: [{ publicKey: keyPair.publicKey }] },
    valueEncoding: 'json',
  })
  await core.ready()

  const signer = await createSigner()
  const good = signer.message(channelId, valid)
  const bad = signer.message(channelId, forged + '-original')
  bad.body = { ...bad.body, content: forged }
  const now = Date.now()
  await core.append({ v: 2, type: 'signed', ts: now, ...good })
  await core.append({ v: 2, type: 'signed', ts: now + 1, ...bad })
  const coreKey = core.key.toString('hex')

  const fileSwarm = new Hyperswarm({ bootstrap })
  const chatSwarm = new Hyperswarm({ bootstrap })
  for (const swarm of [fileSwarm, chatSwarm]) swarm.on('error', () => {})
  fileSwarm.on('connection', conn => {
    conn.on('error', () => {})
    store.replicate(conn)
  })
  const peerId = fileSwarm.keyPair.publicKey.toString('hex')
  const topicHex = topics.chat.toString('hex')

  chatSwarm.on('connection', conn => {
    conn.on('error', () => {})
    const challenge = randomBytes(32)
    let buffer = ''
    const send = frame => conn.write(JSON.stringify({ v: 2, ...frame }) + '\n')
    send({ type: 'session', features: ['sig1'] })
    send({ type: 'channel-challenge', challenge: challenge.toString('hex') })
    send({ type: 'channel-scope', topics: [topicHex] })
    conn.on('data', chunk => {
      buffer += chunk.toString('utf8')
      let index
      while ((index = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, index).trim()
        buffer = buffer.slice(index + 1)
        let frame
        try {
          frame = JSON.parse(line)
        } catch {
          continue
        }
        if (frame?.type !== 'channel-challenge') continue
        const proof = createChannelProof({
          key: resolved.key,
          topic: topics.chat,
          challenge: Buffer.from(String(frame.challenge), 'hex'),
          proverPublicKey: conn.publicKey,
          verifierPublicKey: conn.remotePublicKey,
        })
        if (!proof) continue
        send({
          type: 'channel-proof',
          challenge: frame.challenge,
          proofs: [{ topic: topicHex, proof: proof.toString('hex') }],
        })
        // The hello only tells the peer which writer core to open; the
        // peer still verifies every entry it replicates.
        send({
          type: 'channel-hello',
          peerId,
          authorName: peerId.slice(0, 4),
          channels: [
            {
              channelId,
              createdAt: new Date(now).toISOString(),
              lastMessageAt: new Date(now).toISOString(),
              memberAddresses: [signer.address],
              writerCoreKeys: [coreKey],
            },
          ],
        })
      }
    })
  })

  fileSwarm.join(topics.replication, { client: true, server: true })
  chatSwarm.join(topics.chat, { client: true, server: true })
  return {
    coreKey,
    async stop() {
      await Promise.allSettled([fileSwarm.destroy(), chatSwarm.destroy()])
      await store.close()
      fs.rmSync(directory, { recursive: true, force: true })
    },
  }
}
