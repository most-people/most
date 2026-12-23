// Chat invariants C1–C4 over a real (local) network with process crashes.
// Unlike scripts/chat-chaos.js (in-memory links, graceful stops), every node
// is its own process (scripts/chat-chaos-worker.mjs) on a local HyperDHT
// testnet, one node is the mobile core, and faults are kill -9:
//   kill        a random node is killed (sometimes while a send to it is in
//               flight, which is then not confirmed), messages continue on
//               the others, the node restarts on the same data directory;
//   kill2       two nodes are killed and restarted;
//   restart     a node stops gracefully and restarts;
//   partition   the nodes split in two groups whose connections are refused
//               and closed (chat-chaos-worker.mjs), the DHT stays reachable;
//   partition+kill  both, the victim restarting inside the partition;
//   none        messages only.
// After each round the partition heals, then every online node must hold the
// same set, including every confirmed message (timeout 60s).
// C5 runs at the end, once with a desktop node and once with the mobile core
// left alone: every node is killed, a helper sends one message and is killed,
// then only the lone node starts and reports what it can read; the helper
// then returns and the time until the lone node sees that message is logged.
// The JSONL log uses the same events as chat-chaos.js, so
//   node scripts/chat-chaos.js --summarize <log>
// recomputes C1–C4 and convergence from it.
//
//   node scripts/chat-chaos-net.js --rounds 100 --rng 20261202 --out net.jsonl
//
// Across machines: --placement gives each node's host (local or
// ssh://user@host; the mobile core needs app/node_modules, so keep it local),
// --remote-dir and --remote-node locate the repository and Node there, and
// --bootstrap host:port[,host:port] replaces the local testnet. A remote node
// is killed by asking it to SIGKILL itself.
//
//   node scripts/chat-chaos-net.js --placement local,ssh://root@a,ssh://root@b,local //     --bootstrap 203.0.113.1:49800 --remote-dir /opt/most --rounds 100 --out net.jsonl
import { fork, spawn } from 'node:child_process'
import readline from 'node:readline'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Wallet } from 'ethers'
import createTestnet from 'hyperdht/testnet.js'
import { resolveChannelHandle } from '../server/src/core/channelKeysV2.js'
import { signedMessage } from '../server/tests/helpers/signedMessage.js'

const KINDS = ['desktop', 'desktop', 'desktop', 'mobile']
const NODES = KINDS.length
// --channel picks another public channel; announces of killed nodes stay in
// a real DHT for a while, so repeated runs on one name slow each other down.
let CHANNEL = 'chaos-net-room'
const CONVERGE_TIMEOUT = 60000
const WORKER = fileURLToPath(
  new URL('./chat-chaos-worker.mjs', import.meta.url)
)

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

function args() {
  const out = {}
  const argv = process.argv.slice(2)
  for (let i = 0; i < argv.length; i += 2) out[argv[i].slice(2)] = argv[i + 1]
  return out
}

function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const signers = Array.from({ length: NODES }, () => Wallet.createRandom())
const messageId = (node, seq) =>
  `${String(node).padStart(8, '0')}-0000-4000-8000-${String(seq).padStart(12, '0')}`

function startWorker(node, dir, bootstrap, where = 'local', remote = {}) {
  const argv = [KINDS[node], '', JSON.stringify(bootstrap), CHANNEL]
  let child
  let sendMessage
  const onMessage = handler => {
    if (where === 'local') {
      child.on('message', handler)
      return
    }
    readline
      .createInterface({ input: child.stdout })
      .on('line', line => handler(JSON.parse(line)))
  }
  if (where === 'local') {
    argv[1] = path.join(dir, `node-${node}`)
    // --log-dir keeps each local node's engine log, one file per node.
    const logFd = remote.logDir
      ? fs.openSync(path.join(remote.logDir, `node-${node}.log`), 'a')
      : 'ignore'
    child = fork(WORKER, argv, {
      stdio: ['ignore', logFd, logFd, 'ipc'],
      env: { ...process.env, MOST_CHAOS_LOG_TIME: remote.logDir ? '1' : '' },
    })
    sendMessage = message => child.send(message)
  } else {
    argv[1] = `${remote.dataRoot}/node-${node}`
    const quote = value => `'${String(value).replaceAll("'", `'"'"'`)}'`
    child = spawn(
      'ssh',
      [
        '-o',
        'BatchMode=yes',
        where.replace(/^ssh:\/\//, ''),
        [
          remote.node,
          `${remote.dir}/scripts/chat-chaos-worker.mjs`,
          ...argv.map(quote),
        ].join(' '),
      ],
      { stdio: ['pipe', 'pipe', 'ignore'] }
    )
    child.stdin.on('error', () => {})
    sendMessage = message => child.stdin.write(`${JSON.stringify(message)}\n`)
  }
  let nextId = 0
  const pending = new Map()
  const ready = new Promise((resolve, reject) => {
    child.once('exit', code => reject(new Error(`node ${node} exited ${code}`)))
    onMessage(message => {
      if (message.ready) return resolve()
      const waiter = pending.get(message.id)
      if (!waiter) return
      pending.delete(message.id)
      if (message.ok) waiter.resolve(message.result)
      else waiter.reject(new Error(message.error))
    })
  })
  const exited = new Promise(resolve => child.once('exit', resolve))
  child.on('exit', () => {
    for (const waiter of pending.values()) {
      waiter.reject(new Error(`node ${node} exited`))
    }
    pending.clear()
  })
  const call = (cmd, input = {}) =>
    new Promise((resolve, reject) => {
      const id = (nextId += 1)
      pending.set(id, { resolve, reject })
      sendMessage({ id, cmd, ...input })
    })
  // kill -9: a local child directly, a remote one by asking it to SIGKILL
  // itself (killing the ssh client would leave it running).
  const kill = () => {
    if (where === 'local') child.kill('SIGKILL')
    else sendMessage({ cmd: 'crash' })
  }
  return { child, ready, call, kill, exited }
}

async function run(options) {
  const rounds = Number(options.rounds || 100)
  const rngSeed = Number(options.rng || Date.now() % 2 ** 31)
  const rng = mulberry32(rngSeed)
  const pick = n => Math.floor(rng() * n)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'most-chat-chaos-net-'))
  const out = fs.openSync(options.out || 'chat-chaos-net.jsonl', 'a')
  const t0 = Date.now()
  const log = event =>
    fs.writeSync(out, `${JSON.stringify({ t: Date.now() - t0, ...event })}\n`)
  const placement = options.placement
    ? options.placement.split(',')
    : new Array(NODES).fill('local')
  if (placement.length !== NODES) {
    throw new Error(`--placement needs ${NODES} entries`)
  }
  const remote = {
    dir: options['remote-dir'] || '/opt/most',
    node: options['remote-node'] || 'node',
    dataRoot: `/tmp/most-chat-net-${Date.now()}`,
    logDir: options['log-dir'] || '',
  }
  if (remote.logDir) fs.mkdirSync(remote.logDir, { recursive: true })
  const testnet = options.bootstrap ? null : await createTestnet(3)
  const bootstrap = options.bootstrap
    ? options.bootstrap.split(',')
    : testnet.bootstrap.map(({ host, port }) => `${host}:${port}`)
  log({
    type: 'meta',
    mode: 'network',
    kinds: KINDS,
    nodes: NODES,
    placement: placement.map(where => (where === 'local' ? 'local' : 'remote')),
    bootstrap: options.bootstrap ? 'configured' : 'local testnet',
    rounds,
    rngSeed,
    commit: options.commit || '',
    node: process.version,
    platform: `${os.platform()} ${os.release()} ${os.arch()}`,
  })

  if (options.channel) CHANNEL = options.channel
  const channelId = resolveChannelHandle(CHANNEL).channelKey
  const workers = new Array(NODES).fill(null)
  const seq = new Array(NODES).fill(0)
  const sent = []
  // Group of each node while partitioned, else null.
  let groupOf = null
  const keysOf = async node => {
    // Swarm servers start listening shortly after the worker is ready.
    const deadline = Date.now() + 10000
    let keys = await workers[node].call('keys')
    while (keys.length < 2 && Date.now() < deadline) {
      await sleep(100)
      keys = await workers[node].call('keys')
    }
    return keys
  }
  const applyPartition = async () => {
    const nodes = online()
    const keys = await Promise.all(nodes.map(keysOf))
    await Promise.all(
      nodes.map(node =>
        workers[node].call('block', {
          keys: groupOf
            ? nodes.flatMap((other, j) =>
                groupOf(other) === groupOf(node) ? [] : keys[j]
              )
            : [],
        })
      )
    )
  }
  // A killed remote node may still hold its storage lock for a moment.
  const previous = new Array(NODES).fill(null)
  const start = async node => {
    if (previous[node]) await previous[node].exited
    const worker = startWorker(node, dir, bootstrap, placement[node], remote)
    await worker.ready
    workers[node] = worker
    if (groupOf) await applyPartition()
  }
  const kill = node => {
    workers[node].kill()
    previous[node] = workers[node]
    workers[node] = null
  }
  const stop = async node => {
    await workers[node].call('stop').catch(() => {})
    previous[node] = workers[node]
    workers[node] = null
  }
  const online = () => workers.flatMap((w, i) => (w ? [i] : []))
  const newMessage = async node => {
    const message = {
      node,
      id: messageId(node, (seq[node] += 1)),
      content: rng() < 0.3 ? 'ok' : `m ${node}.${seq[node]}`,
    }
    message.signed = await signedMessage(channelId, message.content, {
      signer: signers[node],
      id: message.id,
    })
    return message
  }
  const send = async (round, node, message, retry = false) => {
    log({ type: 'send', round, node, id: message.id, retry })
    await workers[node].call('send', { signed: message.signed })
    log({ type: 'confirm', round, node, id: message.id })
    if (!retry) sent.push({ ...message, round })
  }

  const ids = node => workers[node].call('ids')
  // Wait until every online node holds the same set, including every
  // confirmed message (C4). A send cut off by a crash may have been written
  // and must then reach every node too. Returns ms, or null on timeout.
  const converge = async () => {
    const startedAt = Date.now()
    const want = sent.map(m => m.id)
    while (Date.now() - startedAt < CONVERGE_TIMEOUT) {
      const all = await Promise.all(online().map(ids))
      const sets = all.map(list => [...list].sort().join(','))
      if (
        all.every(list => want.every(id => list.includes(id))) &&
        new Set(sets).size === 1
      ) {
        return Date.now() - startedAt
      }
      await sleep(200)
    }
    return null
  }
  // C5: what `alone` can read when every other member is offline.
  const c5 = async (round, alone, helper) => {
    const before = await ids(alone)
    for (const node of online()) kill(node)
    await start(helper)
    const unseen = await newMessage(helper)
    await send(round, helper, unseen)
    kill(helper)
    await start(alone)
    const readable = await ids(alone)
    log({ type: 'c5-helper-start', round, at: new Date().toISOString() })
    await start(helper)
    const reconnectedAt = Date.now()
    let after = await ids(alone)
    while (!after.includes(unseen.id) && Date.now() - reconnectedAt < 60000) {
      await sleep(200)
      after = await ids(alone)
    }
    log({
      type: 'c5',
      round,
      node: alone,
      kind: KINDS[alone],
      beforeIsolation: before.length,
      readableAlone: readable.length,
      allPriorReadable: before.every(id => readable.includes(id)),
      sentWhileOfflineVisibleAlone: readable.includes(unseen.id),
      visibleAfterReconnectMs: after.includes(unseen.id)
        ? Date.now() - reconnectedAt
        : null,
    })
    for (let node = 0; node < NODES; node += 1) {
      if (!workers[node]) await start(node)
    }
    log({ type: 'heal', round })
    const ms = await converge()
    for (const node of online()) {
      log({ type: 'observe', round, node, ids: await ids(node) })
    }
    log({ type: 'converged', round, ms, c5: true })
  }

  try {
    for (let node = 0; node < NODES; node += 1) await start(node)

    for (let round = 0; round < rounds; round += 1) {
      const roll = rng()
      const fault =
        roll < 0.3
          ? 'kill'
          : roll < 0.4
            ? 'kill2'
            : roll < 0.55
              ? 'restart'
              : roll < 0.75
                ? 'partition'
                : roll < 0.85
                  ? 'partition+kill'
                  : 'none'
      log({ type: 'fault', round, fault })
      if (fault.startsWith('partition')) {
        // A random split with both sides non-empty.
        const mask = 1 + pick(2 ** NODES - 2)
        groupOf = node => (mask >> node) & 1
        await applyPartition()
        log({ type: 'partition', round, mask })
      }
      const victims =
        fault === 'none' || fault === 'partition'
          ? []
          : fault === 'kill2'
            ? [pick(NODES), pick(NODES)].filter((v, i, a) => a.indexOf(v) === i)
            : [pick(NODES)]
      const faultAt = pick(4)
      const count = 1 + pick(6)
      for (let i = 0; i < count; i += 1) {
        if (i === faultAt) {
          for (const victim of victims) {
            if (!workers[victim]) continue
            if (fault === 'restart') {
              log({ type: 'stop', round, node: victim })
              await stop(victim)
              continue
            }
            // Sometimes the crash lands while a send is in flight.
            if (rng() < 0.5) {
              const message = await newMessage(victim)
              log({ type: 'send', round, node: victim, id: message.id })
              workers[victim].call('send', { signed: message.signed }).then(
                () => {},
                () => {}
              )
              await sleep(pick(20))
              log({ type: 'unconfirmed', round, node: victim, id: message.id })
            }
            log({ type: 'kill', round, node: victim })
            kill(victim)
          }
        }
        const candidates = online()
        if (candidates.length === 0) break
        const node = candidates[pick(candidates.length)]
        const mine = sent.filter(m => m.node === node)
        if (mine.length > 0 && rng() < 0.1) {
          await send(round, node, mine[pick(mine.length)], true)
        } else {
          await send(round, node, await newMessage(node))
        }
      }
      for (const victim of victims) {
        if (!workers[victim]) {
          await start(victim)
          log({ type: 'start', round, node: victim })
        }
      }
      if (groupOf) {
        // Oracle for the fault itself: before healing, no message confirmed
        // this round on one side may be held by a node on the other side.
        await sleep(1000)
        const sentBy = new Map(
          sent.filter(m => m.round === round).map(m => [m.id, m.node])
        )
        let leaks = 0
        for (const node of online()) {
          for (const id of await workers[node].call('ids')) {
            if (sentBy.has(id) && groupOf(sentBy.get(id)) !== groupOf(node)) {
              leaks += 1
            }
          }
        }
        log({ type: 'isolation', round, checked: sentBy.size, leaks })
        groupOf = null
        await applyPartition()
      }
      log({ type: 'heal', round })
      const ms = await converge()
      for (const node of online()) {
        log({
          type: 'observe',
          round,
          node,
          ids: await workers[node].call('ids'),
        })
      }
      log({ type: 'converged', round, ms })
    }
    const mobile = KINDS.indexOf('mobile')
    await c5(rounds, 0, mobile === 1 ? 2 : 1)
    await c5(rounds + 1, mobile, 0)
  } finally {
    for (const node of online()) kill(node)
    await Promise.all(previous.map(worker => worker?.exited))
    await testnet?.destroy()
    fs.closeSync(out)
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

if (path.resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) {
  run(args()).catch(error => {
    console.error(error)
    process.exitCode = 1
  })
}
