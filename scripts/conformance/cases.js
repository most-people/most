// Conformance cases (docs/independent-implementation-design.md §3.2). The
// reference node is the peer; each case reports pass / fail / skipped, how it
// was judged, and why.
import { randomBytes } from 'node:crypto'
import path from 'node:path'
import { MostBoxEngine } from '../../server/src/index.js'
import { calculateCid } from '../../server/src/core/cid.js'
import { parseMostLink } from '../../server/src/core/mostLink.js'
import { createSigner } from './signer.js'
import { waitUntil } from './subjects.js'

const CHAT_TIMEOUT_MS = 120000
const FILE_TIMEOUT_MS = 120000

export const CASE_NAMES = [
  'chat-receive',
  'chat-send',
  'file-download-relay',
  'file-seed',
]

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

async function chatReference(ctx) {
  if (!ctx.chat) {
    const engine = await startReference(ctx, 'reference-chat')
    const signer = await createSigner()
    await engine.createChannel(ctx.handle, 'public', {
      ownerAddress: signer.address,
    })
    ctx.chat = { engine, signer }
    await ctx.subject.join(ctx.handle)
  }
  return ctx.chat
}

const CASES = {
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
      messages: received.map(({ content, author }) => ({ content, author })),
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
    const pass = Buffer.compare(Buffer.from(buffer), bytes) === 0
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
    const cid = (await calculateCid(Buffer.from(buffer))).cid.toString()
    const pass = cid === parsed.cid
    return {
      result: pass ? 'pass' : 'fail',
      mode: 'automatic',
      detail: pass ? '' : `recomputed CID ${cid} differs`,
    }
  },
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
