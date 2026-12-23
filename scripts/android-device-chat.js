// Chat on a real Android phone against desktop nodes on other machines, on
// the public DHT. Drives the installed MostBox app over ADB (UI automation;
// the phone must already be logged in, see below) and runs desktop chat
// nodes (scripts/chat-chaos-worker.mjs) over SSH.
//
// Phases, logged as JSON lines:
// - join: peers hold a message in a new channel; the phone joins it through
//   the UI; time until that message is on screen (first connection).
// - rounds: force-stop the app, every peer sends a message, wait, cold-start
//   the app; time until all of them are on screen (reconnect, C5). Then the
//   phone sends a message; time until every peer has it.
//
// Times are from the ADB command to the first UI dump that shows the text, so
// they include up to one dump (3.3-3.7 s on a Redmi K30S Ultra). The phone types with `adb shell input
// text`, which many Chinese IMEs mangle except for digits, so channel names
// and phone messages are digits.
//
//   node scripts/android-device-chat.js --peers ssh://root@a,ssh://root@b \
//     --remote-dir /opt/most --remote-node node --channel 1207002 \
//     --rounds 20 --out device.jsonl
//
// --switch 1 replaces the reconnect rounds: with the app open, Wi-Fi is
// toggled each round; the time until the peers' messages show and the
// phone's message arrives is logged as `switch` / `phone-send` events.
// --steady 1 keeps the app open and only exchanges messages each round.
// --skip-join 1 starts at the rounds, in a channel the phone already joined.
// --trace 1 keeps each peer's connection trace and engine log next to --out
// (<out>.peer-<i>.log); the start event records each host's clock offset.
//
// Statistics only from the log:
//   node scripts/android-device-chat.js --summarize device.jsonl
//
// Before: install the app, accept the privacy notice, log in (节点 → 管理连接
// → 远程账号 with digits) and leave it on the chat list.
import { execFile, spawn } from 'node:child_process'
import readline from 'node:readline'
import fs from 'node:fs'
import { promisify } from 'node:util'
import { Wallet } from 'ethers'
import { resolveChannelHandle } from '../server/src/core/channelKeysV2.js'
import { signedMessage } from '../server/tests/helpers/signedMessage.js'
import {
  adb,
  deviceName,
  exact,
  forceStop,
  has,
  launch,
  networkType,
  screen,
  tap,
  waitFor,
} from './android-ui.js'

const run = promisify(execFile)
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const VISIBLE_TIMEOUT = 120000
const PEER_STOP_MS = 30000
const PEER_EXIT_MS = 10000

function args() {
  const out = {}
  const argv = process.argv.slice(2)
  for (let i = 0; i < argv.length; i += 2) out[argv[i].slice(2)] = argv[i + 1]
  return out
}

// --- phone --------------------------------------------------------------

// From anywhere in the app to the channel's message view.
async function openChannel(channel) {
  const title = `#${channel}`
  // A dialog left from earlier use (e.g. a failed download) covers the list.
  await tap(exact('确定'))
  const nodes = await waitFor(
    n => has(n, '输入消息') || n.some(x => x.text.includes(title)),
    60000
  )
  if (!nodes) throw new Error('app did not show the chat list or channel')
  if (has(nodes, '输入消息') && has(nodes, title)) return
  if (!(await tap(n => n.text.includes(title) || n.desc.includes(title))))
    throw new Error(`channel ${title} not in the list`)
  if (!(await waitFor(n => has(n, '输入消息'), 15000)))
    throw new Error('channel view did not open')
}

async function joinChannel(channel) {
  await launch()
  // The app may cold-start into another channel; step back to the list.
  const deadline = Date.now() + 60000
  for (;;) {
    const nodes = await screen()
    if (nodes.some(n => n.desc === '创建或加入频道')) break
    if (Date.now() > deadline) throw new Error('chat list did not open')
    if (!(await tap(n => n.desc === '返回频道列表', nodes))) {
      await tap(n => n.desc === '聊天', nodes)
    }
  }
  await tap(n => n.desc === '创建或加入频道')
  await waitFor(n => has(n, '输入频道名称'), 10000)
  await tap(n => n.desc === '输入频道名称' || n.text === '输入频道名称')
  await adb('shell', 'input', 'text', channel)
  await tap(exact('加入'))
  if (!(await waitFor(n => has(n, '输入消息'), 20000)))
    throw new Error('channel view did not open after join')
}

async function phoneSend(content) {
  await tap(n => n.desc === '输入消息' || n.text === '输入消息')
  await adb('shell', 'input', 'text', content)
  const nodes = await screen()
  const sentAt = Date.now()
  if (!(await tap(exact('发送消息'), nodes))) throw new Error('no send button')
  await adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
  return sentAt
}

// --- desktop peers --------------------------------------------------------

const quote = value => `'${String(value).replaceAll("'", `'"'"'`)}'`
const ssh = (where, command) =>
  run('ssh', ['-o', 'BatchMode=yes', where.replace(/^ssh:\/\//, ''), command], {
    maxBuffer: 64 << 20,
  }).then(r => r.stdout)

// With traceLog the worker writes its connection trace (MOST_CHAOS_TRACE)
// and engine log to that file on the peer's host.
function startPeer(where, { dir, node, dataPath, channel, traceLog }) {
  const command = [
    node,
    `${dir}/scripts/chat-chaos-worker.mjs`,
    ...['desktop', dataPath, 'null', channel].map(quote),
  ].join(' ')
  const child = spawn(
    'ssh',
    [
      '-o',
      'BatchMode=yes',
      where.replace(/^ssh:\/\//, ''),
      traceLog
        ? `mkdir -p ${quote(dataPath)} && MOST_CHAOS_TRACE=1 ${command} 2>>${quote(traceLog)}`
        : command,
    ],
    { stdio: ['pipe', 'pipe', 'ignore'] }
  )
  child.stdin.on('error', () => {})
  let nextId = 0
  const pending = new Map()
  const ready = new Promise((resolve, reject) => {
    child.once('exit', code => reject(new Error(`${where} exited ${code}`)))
    readline.createInterface({ input: child.stdout }).on('line', line => {
      const message = JSON.parse(line)
      if (message.ready) return resolve()
      const waiter = pending.get(message.id)
      if (!waiter) return
      pending.delete(message.id)
      if (message.ok) waiter.resolve(message.result)
      else waiter.reject(new Error(message.error))
    })
  })
  const call = (cmd, input = {}) =>
    new Promise((resolve, reject) => {
      const id = (nextId += 1)
      pending.set(id, { resolve, reject })
      child.stdin.write(`${JSON.stringify({ id, cmd, ...input })}\n`)
    })
  const exited = new Promise(resolve => child.once('exit', resolve))
  return { where, ready, call, child, exited }
}

// --- summary --------------------------------------------------------------

function percentile(values, p) {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)]
}

export function summarize(events) {
  const stats = values => {
    const ok = values.filter(v => typeof v === 'number')
    return {
      n: values.length,
      failed: values.length - ok.length,
      p50: percentile(ok, 0.5),
      p95: percentile(ok, 0.95),
    }
  }
  const of = type => events.filter(e => e.type === type)
  const reconnect = of('reconnect')
  const sends = of('phone-send')
  const peerCount = Math.max(0, ...sends.map(e => e.arrivedMs.length))
  return {
    runs: of('start').map(({ runId, device, network, peers }) => ({
      runId,
      device,
      network,
      peers,
    })),
    joinMs: stats(of('join').map(e => e.visibleMs)),
    // Cold start to the channel view, then to every peer message on screen.
    openedMs: stats(reconnect.map(e => e.openedMs)),
    reconnectVisibleMs: stats(reconnect.map(e => e.visibleMs)),
    reconnectAfterOpenMs: stats(
      reconnect.map(e =>
        e.visibleMs === null || e.openedMs === null
          ? null
          : e.visibleMs - e.openedMs
      )
    ),
    phoneSendMs: Array.from({ length: peerCount }, (_, i) =>
      stats(sends.map(e => e.arrivedMs[i] ?? null))
    ),
    switchVisibleMs: Object.fromEntries(
      ['wifi', 'cellular'].map(to => [
        to,
        stats(
          of('switch')
            .filter(e => e.to === to)
            .map(e => e.visibleMs)
        ),
      ])
    ),
    errors: of('error').length,
  }
}

// --- run ------------------------------------------------------------------

async function main() {
  const options = args()
  if (options.summarize) {
    const events = fs
      .readFileSync(options.summarize, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map(line => JSON.parse(line))
    console.log(JSON.stringify(summarize(events), null, 2))
    return
  }
  const peersAt = (options.peers || '').split(',').filter(Boolean)
  if (!peersAt.length || !options.channel) {
    throw new Error('--peers and --channel are required')
  }
  const channel = options.channel
  const rounds = Number(options.rounds || 10)
  const out = fs.openSync(options.out || 'android-device-chat.jsonl', 'a')
  const t0 = Date.now()
  const log = event =>
    fs.writeSync(
      out,
      `${JSON.stringify({ t: Date.now() - t0, channel, ...event })}\n`
    )
  const channelId = resolveChannelHandle(channel).channelKey
  const runId = Date.now().toString(36)
  const traceLog = i => `/tmp/most-device-chat-${runId}/peer-${i}.log`
  // Host clock minus ours, from the midpoint of one SSH round trip.
  const clockOffsetMs = options.trace
    ? await Promise.all(
        peersAt.map(async where => {
          const before = Date.now()
          const remote = Number(await ssh(where, 'date +%s%3N'))
          return remote - Math.round((before + Date.now()) / 2)
        })
      )
    : null
  log({
    type: 'start',
    runId,
    startedAt: new Date(t0).toISOString(),
    rounds,
    device: await deviceName(),
    network: await networkType(),
    peers: peersAt.length,
    clockOffsetMs,
  })

  // --remote-node: one command for all peers, or one per peer (comma list).
  const nodes = (options['remote-node'] || 'node').split(',')
  const peers = peersAt.map((where, i) =>
    startPeer(where, {
      dir: options['remote-dir'],
      node: nodes[i] ?? nodes[0],
      dataPath: `/tmp/most-device-chat-${runId}/peer-${i}`,
      channel,
      traceLog: options.trace ? traceLog(i) : null,
    })
  )
  // A peer whose node.stop() hangs must not hang the run: after a grace
  // period close its stdin (the worker exits on EOF), then kill the ssh.
  const stopPeer = async peer => {
    const within = (promise, ms) =>
      Promise.race([promise.then(() => true), sleep(ms).then(() => false)])
    if (
      await within(
        peer.call('stop').catch(() => {}),
        PEER_STOP_MS
      )
    ) {
      if (await within(peer.exited, PEER_EXIT_MS)) return
    }
    peer.child.stdin.end()
    if (await within(peer.exited, PEER_EXIT_MS)) return
    peer.child.kill()
    await within(peer.exited, PEER_EXIT_MS)
  }
  const stopAll = () => Promise.all(peers.map(stopPeer))
  try {
    await Promise.all(peers.map(p => p.ready))
    const signers = peers.map(() => Wallet.createRandom())
    let seq = 0
    const peerSend = async i => {
      seq += 1
      const content = `${runId}p${i}m${seq}`
      await peers[i].call('send', {
        signed: await signedMessage(channelId, content, { signer: signers[i] }),
      })
      return content
    }

    // Phase 1: first connection (skipped when the phone is already in it).
    if (!options['skip-join']) {
      const before = await Promise.all(peers.map((_, i) => peerSend(i)))
      const joinAt = Date.now()
      await joinChannel(channel)
      const joinedMs = Date.now() - joinAt
      const seen = await waitFor(
        n => before.every(c => has(n, c)),
        VISIBLE_TIMEOUT
      )
      log({
        type: 'join',
        joinedMs,
        visibleMs: seen ? Date.now() - joinAt : null,
      })
    }

    // Phone sends; time until every peer has one more message.
    const measurePhoneSend = async round => {
      const known = await Promise.all(peers.map(p => p.call('ids')))
      const content = `${round}${Math.floor(Math.random() * 1e6)}`
      const sendAt = await phoneSend(content).catch(error => {
        log({ type: 'error', round, where: 'send', message: error.message })
        return Date.now()
      })
      const arrivedMs = await Promise.all(
        peers.map(async (peer, i) => {
          const deadline = sendAt + VISIBLE_TIMEOUT
          while (Date.now() < deadline) {
            const ids = await peer.call('ids')
            if (ids.length > known[i].length) return Date.now() - sendAt
            await sleep(250)
          }
          return null
        })
      )
      log({ type: 'phone-send', round, arrivedMs })
    }

    // Phase 2, --steady: the app stays open in the channel; each round a peer
    // message must show up and a phone message must reach the peers.
    if (options.steady) {
      await launch()
      await openChannel(channel)
      for (let round = 1; round <= rounds; round += 1) {
        const contents = await Promise.all(peers.map((_, i) => peerSend(i)))
        const sentAt = Date.now()
        const shown = await waitFor(
          n => contents.every(c => has(n, c)),
          VISIBLE_TIMEOUT
        )
        log({
          type: 'steady',
          round,
          visibleMs: shown ? Date.now() - sentAt : null,
        })
        await measurePhoneSend(round)
      }
      return
    }

    // Phase 2, --switch: the app stays open in the channel while Wi-Fi is
    // turned on or off (the phone then moves between Wi-Fi and cellular).
    if (options.switch) {
      await launch()
      await openChannel(channel)
      for (let round = 1; round <= rounds; round += 1) {
        const to = (await networkType()) === 'wifi' ? 'cellular' : 'wifi'
        const switchAt = Date.now()
        await adb('shell', 'svc', 'wifi', to === 'wifi' ? 'enable' : 'disable')
        let netReadyMs = null
        while (Date.now() - switchAt < 60000) {
          if ((await networkType()) === to) {
            netReadyMs = Date.now() - switchAt
            break
          }
          await sleep(500)
        }
        const contents = await Promise.all(peers.map((_, i) => peerSend(i)))
        const sentAt = Date.now()
        const shown = await waitFor(
          n => contents.every(c => has(n, c)),
          VISIBLE_TIMEOUT
        )
        log({
          type: 'switch',
          round,
          to,
          netReadyMs,
          visibleMs: shown ? Date.now() - sentAt : null,
        })
        await measurePhoneSend(round)
        await sleep(5000 + Math.floor(Math.random() * 10000))
      }
      return
    }

    // Phase 2: reconnect rounds.
    for (let round = 1; round <= rounds; round += 1) {
      await forceStop()
      const contents = await Promise.all(peers.map((_, i) => peerSend(i)))
      const gapMs = 5000 + Math.floor(Math.random() * 15000)
      await sleep(gapMs)
      const launchAt = Date.now()
      await launch()
      const openedMs = await openChannel(channel).then(
        () => Date.now() - launchAt,
        error => {
          log({ type: 'error', round, where: 'open', message: error.message })
          return null
        }
      )
      const opened = openedMs !== null
      const shown = opened
        ? await waitFor(n => contents.every(c => has(n, c)), VISIBLE_TIMEOUT)
        : null
      log({
        type: 'reconnect',
        round,
        gapMs,
        launchT: launchAt - t0,
        openedMs,
        visibleMs: shown ? Date.now() - launchAt : null,
      })
      if (opened) await measurePhoneSend(round)
    }
  } finally {
    await stopAll()
    if (options.trace) {
      for (const [i, where] of peersAt.entries()) {
        fs.writeFileSync(
          `${options.out || 'android-device-chat.jsonl'}.peer-${i}.log`,
          await ssh(where, `cat ${quote(traceLog(i))}`)
        )
      }
    }
    log({ type: 'end' })
  }
}

main().catch(error => {
  console.error(error)
  process.exit(1)
})
