// One chat node for scripts/chat-chaos-net.js, run as its own process so the
// parent can kill -9 it. argv: <desktop|mobile> <dataPath> <bootstrap JSON>
// <channel>. Commands arrive over IPC: {id, cmd: 'send', signed},
// {id, cmd: 'ids'}, {id, cmd: 'keys'} and {id, cmd: 'block', keys};
// replies are {id, ok, result | error}. Without an IPC channel (started over
// SSH on another host) the same messages are JSON lines on stdin and stdout,
// engine logs go to stderr, and {cmd: 'crash'} makes the process SIGKILL
// itself. A desktop node does not load the mobile core, so a host only needs
// the root dependencies.
import { createRequire } from 'node:module'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'
import b4a from 'b4a'
import { MostBoxEngine } from '../server/src/index.js'

const [kind, dataPath, bootstrapJson, channel] = process.argv.slice(2)
const stdio = typeof process.send !== 'function'
if (process.env.MOST_CHAOS_LOG_TIME) {
  const log = console.log
  console.log =
    console.warn =
    console.info =
      (...items) => log(new Date().toISOString(), ...items)
}
if (stdio) {
  const toStderr = (...items) => process.stderr.write(`${items.join(' ')}\n`)
  console.log = console.warn = console.info = toStderr
}
const reply = stdio
  ? message => process.stdout.write(`${JSON.stringify(message)}\n`)
  : message => process.send(message)

// Partitions: the parent tells each node which remote swarm keys are on the
// other side. Connections to or from those keys are refused and open ones are
// closed, at the HyperDHT connection layer of this process; the DHT itself
// stays reachable, as when a link between two groups fails. The desktop
// engine and the mobile core each resolve their own HyperDHT copy.
const localKeys = new Set()
let blocked = new Set()
const sockets = new Set()
const keyOf = key => (key ? b4a.toString(key, 'hex') : '')
function track(socket) {
  sockets.add(socket)
  socket.once('close', () => sockets.delete(socket))
  if (blocked.has(keyOf(socket.remotePublicKey))) socket.destroy()
}
const mobileCoreUrl = new URL('../app/backend/mobile-core.mjs', import.meta.url)
for (const from of kind === 'mobile'
  ? [import.meta.url, mobileCoreUrl.href]
  : [import.meta.url]) {
  const require = createRequire(fileURLToPath(from))
  const dhtRequire = createRequire(
    createRequire(require.resolve('hyperswarm')).resolve('hyperdht')
  )
  const DHT = dhtRequire('hyperdht')
  const Server = dhtRequire('./lib/server.js')
  if (DHT.prototype.__chaosPatched) continue
  DHT.prototype.__chaosPatched = true
  const connect = DHT.prototype.connect
  DHT.prototype.connect = function (...args) {
    const socket = connect.apply(this, args)
    track(socket)
    return socket
  }
  const listen = Server.prototype.listen
  Server.prototype.listen = function (keyPair, ...rest) {
    if (keyPair?.publicKey) localKeys.add(keyOf(keyPair.publicKey))
    return listen.call(this, keyPair, ...rest)
  }
  const onconnection = Server.prototype.onconnection
  Server.prototype.onconnection = function (socket) {
    track(socket)
    if (socket.destroyed) return
    return onconnection.call(this, socket)
  }
}

const bootstrap = JSON.parse(bootstrapJson)
const HISTORY_LIMIT = 100000

let node
if (kind === 'mobile') {
  const { MobileP2PCore } = await import(mobileCoreUrl.href)
  node = new MobileP2PCore({ storagePath: dataPath, bootstrap })
  await node.start()
  await node.createChannel({ name: channel, type: 'public' })
} else {
  node = new MostBoxEngine({ dataPath, bootstrap })
  await node.start()
  await node.createChannel(channel, 'public')
}

const handlers = {
  async send({ signed }) {
    if (kind === 'mobile') {
      await node.sendChannelMessage({ channelName: channel, signed })
    } else {
      await node.sendMessage(channel, signed)
    }
    return true
  },
  async ids() {
    const messages =
      kind === 'mobile'
        ? await node.getChannelMessages({
            channelName: channel,
            limit: HISTORY_LIMIT,
          })
        : await node.getChannelMessages(channel, { limit: HISTORY_LIMIT })
    return messages.map(message => message.clientMessageId).filter(Boolean)
  },
  async stop() {
    await node.stop()
    return true
  },
  keys() {
    return [...localKeys]
  },
  block({ keys }) {
    blocked = new Set(keys)
    for (const socket of sockets) {
      if (blocked.has(keyOf(socket.remotePublicKey))) socket.destroy()
    }
    return sockets.size
  },
}

async function handle({ id, cmd, ...input }) {
  if (cmd === 'crash') process.kill(process.pid, 'SIGKILL')
  try {
    const result = await handlers[cmd](input)
    reply({ id, ok: true, result })
    if (cmd === 'stop') process.exit(0)
  } catch (error) {
    reply({ id, ok: false, error: error.message })
  }
}
if (stdio) {
  readline
    .createInterface({ input: process.stdin })
    .on('line', line => handle(JSON.parse(line)))
} else {
  process.on('message', handle)
}
reply({ ready: true })
