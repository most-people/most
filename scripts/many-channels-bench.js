// How soon can others find a node that holds hundreds of channels? A node
// with too many topics queues DHT requests faster than it sends them, and a
// channel joined meanwhile is not announced for a long time (x.most.red with
// 559 channels, 2027-01-02, docs/validation-status.md).
//
//   node scripts/many-channels-bench.js [--channels 600] [--seconds 60]
//   node scripts/many-channels-bench.js --renew
//
// The DHT is a local testnet. To resemble the public one, every packet the
// measured node sends is delayed, one DHT node in four never answers, and
// packets beyond a rate are lost. The public DHT lost more the more the node
// sent; the rate here is an assumption, not a measurement.
//
// An announce lapses after 20 minutes. --renew waits until all topics are
// announced, moves the clock ahead and measures one round of renewals.
import { fork } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const require = createRequire(import.meta.url)
const DELAY_MS = 120
const MAX_PACKETS_PER_SECOND = 400
const NEW_CHANNELS = 3
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

function slowDownPackets() {
  const UDX = require('udx-native')
  const createSocket = UDX.prototype.createSocket
  let second = 0
  let sent = 0
  UDX.prototype.createSocket = function (...args) {
    const socket = createSocket.apply(this, args)
    const trySend = socket.trySend.bind(socket)
    socket.trySend = (buffer, port, ...rest) => {
      const now = Math.floor(performance.now() / 1000)
      if (now !== second) {
        second = now
        sent = 0
      }
      if (++sent > MAX_PACKETS_PER_SECOND) return
      if (port % 4 === 0) return
      setTimeout(() => {
        if (!socket.closing) trySend(buffer, port, ...rest)
      }, DELAY_MS).unref()
    }
    return socket
  }
}

async function runNode({ dataPath, channels, bootstrap, seconds, renew }) {
  console.log = () => {}
  const Hyperswarm = require('hyperswarm')
  const { MostBoxEngine } = await import('../server/src/index.js')

  const seed = new MostBoxEngine({ dataPath, disableNetwork: true })
  await seed.start()
  for (let i = 0; i < channels; i += 1) await seed.createChannel(`old-${i}`)
  await seed.stop()
  process.send({ event: 'seeded' })

  slowDownPackets()
  const swarms = new Set()
  const joined = []
  const join = Hyperswarm.prototype.join
  Hyperswarm.prototype.join = function (topic, options) {
    swarms.add(this)
    joined.push(Buffer.from(topic).toString('hex'))
    return join.call(this, topic, options)
  }

  const engine = new MostBoxEngine({ dataPath, bootstrap })
  const startedAt = Date.now()
  await engine.start()
  const report = () => {
    const discoveries = [...swarms].flatMap(swarm => [
      ...swarm._discovery.values(),
    ])
    const ios = [...swarms].map(swarm => swarm.dht.io)
    const sum = pick => ios.reduce((total, io) => total + pick(io), 0)
    process.send({
      event: 'status',
      second: Math.round((Date.now() - startedAt) / 1000),
      topics: discoveries.length,
      announced: discoveries.filter(item => item._closestNodes).length,
      waitingRequests: sum(io => io._pending.length),
      requests: sum(io => io.stats.requests.total),
      queries: [...swarms].reduce((n, s) => n + s.dht.stats.queries.total, 0),
    })
  }
  const timer = setInterval(report, 10_000)

  if (renew) {
    const all = [...swarms].flatMap(swarm => [...swarm._discovery.values()])
    while (!all.every(item => item._closestNodes)) await sleep(500)
    report()
    const now = Date.now.bind(Date)
    Date.now = () => now() + 10 * 60_000
    const before = new Map(all.map(item => [item, item._closestNodes]))
    for (const item of all) item.refresh().catch(() => {})
    const renewedAt = performance.now()
    while (!all.every(item => item._closestNodes !== before.get(item))) {
      await sleep(500)
    }
    clearInterval(timer)
    report()
    process.send({
      event: 'renewed',
      topics: all.length,
      seconds: Math.round((performance.now() - renewedAt) / 1000),
    })
    await sleep(100)
    process.exit()
  }

  for (let i = 0; i < NEW_CHANNELS; i += 1) {
    await sleep(i === 0 ? 5000 : (seconds * 1000) / (NEW_CHANNELS + 1))
    const before = joined.length
    await engine.createChannel(`new-${i}`)
    process.send({
      event: 'joined',
      name: `new-${i}`,
      topics: joined.slice(before),
    })
  }
  await sleep(Math.max(0, startedAt + seconds * 1000 - Date.now()))
  clearInterval(timer)
  report()
  process.exit()
}

async function main() {
  const { values } = parseArgs({
    options: {
      channels: { type: 'string', default: '600' },
      seconds: { type: 'string', default: '60' },
      renew: { type: 'boolean', default: false },
    },
  })
  const createTestnet = require('hyperdht/testnet')
  const DHT = require('hyperdht')
  const testnet = await createTestnet(100, { host: '127.0.0.1' })
  const bootstrap = testnet.bootstrap
  const probe = new DHT({ bootstrap })
  const dataPath = fs.mkdtempSync(path.join(os.tmpdir(), 'most-many-'))

  const found = async topic => {
    for await (const reply of probe.lookup(Buffer.from(topic, 'hex'))) {
      if (reply.peers.length > 0) return true
    }
    return false
  }
  const result = { statuses: [], newTopicSeconds: [] }
  const watch = async (name, topic) => {
    const startedAt = Date.now()
    const entry = { name, seconds: null }
    result.newTopicSeconds.push(entry)
    while (child.connected) {
      if (await found(topic)) {
        entry.seconds = (Date.now() - startedAt) / 1000
        console.log(`${name}: found after ${entry.seconds.toFixed(1)} s`)
        return
      }
      await sleep(300)
    }
  }

  const child = fork(fileURLToPath(import.meta.url), ['--node'], {
    env: {
      ...process.env,
      MANY_CHANNELS: JSON.stringify({
        dataPath,
        bootstrap,
        channels: Number(values.channels),
        seconds: Number(values.seconds),
        renew: values.renew,
      }),
    },
  })
  child.on('message', message => {
    if (message.event === 'joined') {
      for (const topic of message.topics) void watch(message.name, topic)
      return
    }
    console.log(JSON.stringify(message))
    if (message.event === 'status') result.statuses.push(message)
  })
  await new Promise(resolve => child.on('exit', resolve))
  for (const { name, seconds } of result.newTopicSeconds) {
    if (seconds === null) console.log(`${name}: not found`)
  }
  await probe.destroy()
  await testnet.destroy()
  fs.rmSync(dataPath, { recursive: true, force: true })
}

if (process.argv.includes('--node')) {
  await runNode(JSON.parse(process.env.MANY_CHANNELS))
} else {
  await main()
  process.exit()
}
