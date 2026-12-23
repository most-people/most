// Conformance cases (docs/independent-implementation-design.md §3.2). The
// reference node is the peer; each case reports pass / fail / skipped, how it
// was judged, and why.
import { createHash, randomBytes } from 'node:crypto'
import path from 'node:path'
import Hyperswarm from 'hyperswarm'
import { MostBoxEngine } from '../../server/src/index.js'
import { calculateCid } from '../../server/src/core/cid.js'
import { parseMostLink } from '../../server/src/core/mostLink.js'
import {
  channelTopics,
  createChannelProof,
  resolveChannelHandle,
} from '../../server/src/core/channelKeysV2.js'
import { createSigner } from './signer.js'
import { startRogueWriter } from './rogueWriter.js'
import { startRogueSeeder } from './rogueSeeder.js'
import { waitUntil } from './subjects.js'

const CHAT_TIMEOUT_MS = 120000
const FILE_TIMEOUT_MS = 120000

// chat-auth runs first: before the reference chat node starts, every chat
// connection on the topic comes from the subject.
export const CASE_NAMES = [
  'chat-auth',
  'chat-reject',
  'chat-receive',
  'chat-send',
  'file-download-relay',
  'file-seed',
  'file-bad-peer',
]

const BAD_PEER_WAIT_MS = 30000

async function startReference(ctx, name) {
  const engine = new MostBoxEngine({
    dataPath: path.join(ctx.workdir, name),
    bootstrap: ctx.bootstrap,
  })
  await engine.start()
  ctx.cleanup.push(() => engine.stop())
  return engine
}

function inOrder(list, expected) {
  let from = 0
  for (const item of expected) {
    const index = list.indexOf(item, from)
    if (index < 0) return false
    from = index + 1
  }
  return true
}

async function joinSubject(ctx) {
  if (!ctx.subjectJoined) {
    await ctx.subject.join(ctx.handle)
    ctx.subjectJoined = true
  }
}

async function chatReference(ctx) {
  if (!ctx.chat) {
    const engine = await startReference(ctx, 'reference-chat')
    const signer = await createSigner()
    await engine.createChannel(ctx.handle, 'public', {
      ownerAddress: signer.address,
    })
    ctx.chat = { engine, signer }
    await joinSubject(ctx)
  }
  return ctx.chat
}

const AUTH_OBSERVE_MS = 15000

// Connects to the chat topic without the channel key and presents a forged
// possession proof (chat.md §3). The subject must not send this channel's
// hello, which is how writer core keys are shared.
// `validProof` is only for testing the probe itself: with a real proof the
// subject must send the hello, otherwise a pass would mean nothing.
export async function probeWithoutKey(ctx, { validProof = false } = {}) {
  const resolved = resolveChannelHandle(ctx.handle)
  const topic = channelTopics(resolved.key).chat
  const topicHex = topic.toString('hex')
  const swarm = new Hyperswarm({ bootstrap: ctx.bootstrap })
  const seen = { connections: 0, challenged: 0, hellos: 0 }
  swarm.on('error', () => {})
  swarm.on('connection', conn => {
    seen.connections += 1
    conn.on('error', () => {})
    let buffer = ''
    const send = frame => conn.write(JSON.stringify({ v: 2, ...frame }) + '\n')
    send({ type: 'session', features: ['sig1'] })
    send({
      type: 'channel-challenge',
      challenge: randomBytes(32).toString('hex'),
    })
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
        if (frame?.type === 'channel-challenge') {
          seen.challenged += 1
          const proof = validProof
            ? createChannelProof({
                key: resolved.key,
                topic,
                challenge: Buffer.from(frame.challenge, 'hex'),
                proverPublicKey: conn.publicKey,
                verifierPublicKey: conn.remotePublicKey,
              }).toString('hex')
            : randomBytes(32).toString('hex')
          send({
            type: 'channel-proof',
            challenge: frame.challenge,
            proofs: [{ topic: topicHex, proof }],
          })
        }
        if (
          frame?.type === 'channel-hello' &&
          Array.isArray(frame.channels) &&
          frame.channels.some(item => item?.channelId === resolved.channelKey)
        ) {
          seen.hellos += 1
        }
      }
    })
  })
  try {
    swarm.join(topic, { client: true, server: true })
    const observeMs = ctx.authObserveMs || AUTH_OBSERVE_MS
    const deadline = Date.now() + observeMs
    while (Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 250))
    }
  } finally {
    await swarm.destroy()
  }
  return seen
}

const CASES = {
  async 'chat-auth'(ctx) {
    await joinSubject(ctx)
    const seen = await probeWithoutKey(ctx)
    ctx.log('chat-auth', 'observed', seen)
    if (seen.challenged === 0) {
      return {
        result: 'fail',
        mode: 'automatic',
        detail: 'no channel-challenge from the subject on the chat topic',
      }
    }
    return {
      result: seen.hellos === 0 ? 'pass' : 'fail',
      mode: 'automatic',
      detail:
        seen.hellos === 0
          ? ''
          : 'subject sent the channel hello to a peer with a forged proof',
    }
  },

  // A member serves a writer core with one valid entry and one whose content
  // was changed after signing (signatures.md §4.4).
  async 'chat-reject'(ctx) {
    await joinSubject(ctx)
    const valid = `conf-valid-${ctx.nonce}`
    const forged = `conf-forged-${ctx.nonce}`
    const writer = await startRogueWriter({
      handle: ctx.handle,
      bootstrap: ctx.bootstrap,
      valid,
      forged,
    })
    ctx.cleanup.push(() => writer.stop())
    ctx.log('chat-reject', 'serving', { coreKey: writer.coreKey })
    if (!ctx.subject.automatic) {
      ctx.say(`被测节点应显示 ${valid}，且不显示 ${forged}`)
      const ok = await ctx.subject.confirm(
        `是否显示了 ${valid} 且没有显示 ${forged}？`
      )
      return { result: ok ? 'pass' : 'fail', mode: 'operator' }
    }
    const received = await waitUntil(
      async () => (await ctx.subject.readMessages(ctx.handle)).includes(valid),
      ctx.timeoutMs || CHAT_TIMEOUT_MS
    )
    if (!received) {
      return {
        result: 'fail',
        mode: 'automatic',
        detail: 'subject never showed the valid entry from the member core',
      }
    }
    // The forged entry follows the valid one in the same core.
    await new Promise(resolve => setTimeout(resolve, 2000))
    const shown = await ctx.subject.readMessages(ctx.handle)
    const leaked = shown.includes(forged)
    return {
      result: leaked ? 'fail' : 'pass',
      mode: 'automatic',
      detail: leaked ? 'subject showed an entry whose signature fails' : '',
    }
  },

  async 'chat-receive'(ctx) {
    const { engine, signer } = await chatReference(ctx)
    const channelId = engine.resolveChannelKey(ctx.handle, {
      ownerAddress: signer.address,
    })
    const texts = [1, 2, 3].map(i => `conf-recv-${ctx.nonce}-${i}`)
    for (const text of texts) {
      await engine.sendMessage(ctx.handle, signer.message(channelId, text), {
        ownerAddress: signer.address,
      })
    }
    ctx.log('chat-receive', 'sent', { texts })
    if (!ctx.subject.automatic) {
      ctx.say(`被测节点应按顺序显示：\n  ${texts.join('\n  ')}`)
      const ok = await ctx.subject.confirm('是否全部显示且顺序一致？')
      return { result: ok ? 'pass' : 'fail', mode: 'operator' }
    }
    const ok = await waitUntil(
      async () => inOrder(await ctx.subject.readMessages(ctx.handle), texts),
      ctx.timeoutMs || CHAT_TIMEOUT_MS
    )
    return {
      result: ok ? 'pass' : 'fail',
      mode: 'automatic',
      detail: ok ? '' : 'subject did not show all messages in order',
    }
  },

  async 'chat-send'(ctx) {
    const { engine, signer } = await chatReference(ctx)
    const texts = [1, 2, 3].map(i => `conf-send-${ctx.nonce}-${i}`)
    await ctx.subject.sendMessages(ctx.handle, texts)
    let received = []
    const ok = await waitUntil(async () => {
      const messages = await engine.getChannelMessages(ctx.handle, {
        ownerAddress: signer.address,
        limit: 1000,
      })
      received = messages.filter(message => texts.includes(message.content))
      return received.length === texts.length
    }, ctx.timeoutMs || CHAT_TIMEOUT_MS)
    ctx.log('chat-send', 'received', {
      // The reference stores only entries whose signature verified.
      messages: received.map(({ content, author, clientMessageId }) => ({
        content,
        author,
        clientMessageId,
        verified: true,
      })),
    })
    if (!ok) {
      return {
        result: 'fail',
        mode: 'automatic',
        detail: `reference accepted ${received.length} of ${texts.length} signed messages`,
      }
    }
    const authors = new Set(received.map(message => message.author))
    const ordered = inOrder(
      received.map(message => message.content),
      texts
    )
    const ownAuthor = authors.has(signer.address)
    const pass = authors.size === 1 && ordered && !ownAuthor
    return {
      result: pass ? 'pass' : 'fail',
      mode: 'automatic',
      detail: pass
        ? ''
        : `authors=${authors.size}, ordered=${ordered}, ownAuthor=${ownAuthor}`,
    }
  },

  // The subject downloads from reference A; A leaves; an empty reference C
  // must get the file from the subject alone (F5, minimal).
  async 'file-download-relay'(ctx) {
    const publisher = await startReference(ctx, 'reference-publisher')
    const bytes = randomBytes(64 * 1024)
    const name = `conf-${ctx.nonce}.bin`
    const published = await publisher.publishFile(bytes, name)
    const link = `most://${published.cid}?filename=${name}`
    ctx.log('file-download-relay', 'published', { cid: published.cid })
    const downloaded = await ctx.subject.download(link)
    if (!downloaded) {
      return {
        result: 'fail',
        mode: ctx.subject.automatic ? 'automatic' : 'operator',
        detail: 'subject did not download the file',
      }
    }
    await publisher.stop()
    ctx.log('file-download-relay', 'publisher-stopped', {})
    const fetcher = await startReference(ctx, 'reference-fetcher')
    try {
      await fetcher.downloadFile(link, null, {
        timeout: ctx.timeoutMs || FILE_TIMEOUT_MS,
      })
    } catch (error) {
      return {
        result: 'fail',
        mode: 'automatic',
        detail: `fresh reference could not fetch from the subject: ${error.message}`,
      }
    }
    const { buffer } = await fetcher.readFileRaw(published.cid)
    const fetched = Buffer.from(buffer)
    const pass = Buffer.compare(fetched, bytes) === 0
    ctx.log('file-download-relay', 'fetched', {
      cid: published.cid,
      recomputedCid: (await calculateCid(fetched)).cid.toString(),
      sha256: createHash('sha256').update(fetched).digest('hex'),
      bytes: fetched.length,
      publisherRunning: false,
    })
    return {
      result: pass ? 'pass' : 'fail',
      mode: 'automatic',
      detail: pass ? '' : 'bytes differ from what was published',
    }
  },

  async 'file-seed'(ctx) {
    const name = `conf-seed-${ctx.nonce}.bin`
    const bytes = randomBytes(48 * 1024)
    const link = await ctx.subject.publish(name, bytes)
    const parsed = parseMostLink(link)
    if (parsed.errorCode || !parsed.cid) {
      return {
        result: 'fail',
        mode: 'automatic',
        detail: `not a valid most:// link: ${link}`,
      }
    }
    ctx.log('file-seed', 'link', { cid: parsed.cid })
    const fetcher = await startReference(ctx, 'reference-seed-fetcher')
    try {
      await fetcher.downloadFile(link, null, {
        timeout: ctx.timeoutMs || FILE_TIMEOUT_MS,
      })
    } catch (error) {
      return {
        result: 'fail',
        mode: 'automatic',
        detail: `reference could not download: ${error.message}`,
      }
    }
    const { buffer } = await fetcher.readFileRaw(parsed.cid)
    const fetched = Buffer.from(buffer)
    const cid = (await calculateCid(fetched)).cid.toString()
    const pass = cid === parsed.cid
    ctx.log('file-seed', 'fetched', {
      cid: parsed.cid,
      recomputedCid: cid,
      sha256: createHash('sha256').update(fetched).digest('hex'),
      bytes: fetched.length,
    })
    return {
      result: pass ? 'pass' : 'fail',
      mode: 'automatic',
      detail: pass ? '' : `recomputed CID ${cid} differs`,
    }
  },
}

// file-privacy.md §9 / F2: a seed that lies about the bytes must not make
// the subject keep or seed them, and the subject must still get the file
// from an honest seed while the liar stays online.
CASES['file-bad-peer'] = async ctx => {
  const bytes = randomBytes(40 * 1024)
  const wrongBytes = randomBytes(bytes.length)
  const cid = (await calculateCid(bytes)).cid.toString()
  const name = `conf-bad-${ctx.nonce}.bin`
  const link = `most://${cid}?filename=${name}`
  const rogue = await startRogueSeeder({
    cid,
    wrongBytes,
    bootstrap: ctx.bootstrap,
  })
  ctx.cleanup.push(() => rogue.stop())
  ctx.log('file-bad-peer', 'rogue-online', { cid })
  const operator = !ctx.subject.automatic
  const mode = operator ? 'operator' : 'automatic'

  // 1. Only the liar is online.
  let firstOk
  if (operator) {
    ctx.say(
      `
[操作] 让被测节点下载：${link}
目前只有一个提供错误字节的来源，正确做法是校验失败、不保存、不做种。`
    )
    firstOk = await ctx.subject.confirm(
      '下载是否以失败结束，且没有保存或做种这个文件？'
    )
  } else {
    let downloaded = false
    try {
      downloaded = await ctx.subject.download(
        link,
        ctx.timeoutMs || BAD_PEER_WAIT_MS
      )
    } catch {}
    firstOk = !downloaded
  }
  ctx.log('file-bad-peer', 'liar-only', {
    rejected: firstOk,
    ...rogue.answered,
  })
  if (!firstOk) {
    return {
      result: 'fail',
      mode,
      detail: 'subject accepted a download whose bytes do not match the CID',
    }
  }
  if (rogue.answered.haves === 0) {
    return {
      result: 'fail',
      mode: 'automatic',
      detail: 'subject never sent a valid want to the rogue seed',
    }
  }

  // 2. An honest seed joins; the liar stays online.
  const publisher = await startReference(ctx, 'reference-bad-peer-publisher')
  await publisher.publishFile(bytes, name)
  ctx.log('file-bad-peer', 'honest-online', { liarOnline: true })
  if (operator) {
    ctx.say(
      '[说明] 诚实种子已上线，坏来源仍在线。请用同一个节点（同一数据目录）重新下载同一链接；确认后工具会停掉诚实种子，坏来源继续在线，再从你的节点下载。'
    )
  }
  const secondOk = await ctx.subject.download(link)
  if (!secondOk) {
    return {
      result: 'fail',
      mode,
      detail: 'subject did not get the file from the honest seed',
    }
  }

  // 3. The subject seeds the right bytes once the honest seed leaves.
  await publisher.stop()
  // The liar stays online, so the fresh reference can reach only the liar
  // (whose bytes it rejects) and the subject.
  ctx.log('file-bad-peer', 'publisher-stopped', {
    liarOnline: true,
    ...rogue.answered,
  })
  const fetcher = await startReference(ctx, 'reference-bad-peer-fetcher')
  try {
    await fetcher.downloadFile(link, null, {
      timeout: ctx.timeoutMs || FILE_TIMEOUT_MS,
    })
  } catch (error) {
    return {
      result: 'fail',
      mode: 'automatic',
      detail: `fresh reference could not fetch from the subject: ${error.message}`,
    }
  }
  const fetched = Buffer.from((await fetcher.readFileRaw(cid)).buffer)
  ctx.log('file-bad-peer', 'fetched', {
    cid,
    recomputedCid: (await calculateCid(fetched)).cid.toString(),
    sha256: createHash('sha256').update(fetched).digest('hex'),
    bytes: fetched.length,
  })
  const pass = Buffer.compare(fetched, bytes) === 0
  return {
    result: pass ? 'pass' : 'fail',
    mode,
    detail: pass ? '' : 'bytes differ from the honest file',
  }
}

export async function runCases(ctx, names = CASE_NAMES) {
  const results = []
  for (const name of names) {
    const started = Date.now()
    ctx.log(name, 'start', {})
    let outcome
    try {
      outcome = await CASES[name](ctx)
    } catch (error) {
      outcome = { result: 'fail', mode: 'automatic', detail: error.message }
    }
    const entry = { name, ...outcome, durationMs: Date.now() - started }
    ctx.log(name, 'end', entry)
    results.push(entry)
  }
  return results
}
