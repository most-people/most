// F5 over real networks with three machines. Each run:
//   1. the publisher publishes a fresh 256KiB file;
//   2. the seed downloads it (recomputing the CID) and starts seeding;
//   3. the publisher exits;
//   4. a fresh node downloads the link, so the seed is the only source.
// Each role runs on this machine (local) or on a host over SSH through
// scripts/relay-worker.js (the repository must be at --remote-dir there, run
// by --remote-node). Every node of every run starts from an empty data
// directory. --bootstrap host:port[,host:port] replaces the upstream DHT
// bootstrap; --relay <public key hex> lets nodes fall back to that relay.
// Events use the relay-churn schema:
//
//   node scripts/real-network-relay.js --publisher local \
//     --seed ssh://root@a.example --fresh ssh://root@b.example \
//     --remote-dir /opt/most --remote-node /usr/bin/node \
//     --bootstrap 203.0.113.1:49800 --runs 30 --out log.jsonl
//   node scripts/relay-churn.js --summarize log.jsonl
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnWorkerCommand } from './relay-churn.js'

const FILE_SIZE = 256 * 1024
const DOWNLOAD_TIMEOUT = 60000

function args() {
  const out = {}
  const argv = process.argv.slice(2)
  for (let i = 0; i < argv.length; i += 2) out[argv[i].slice(2)] = argv[i + 1]
  return out
}

const options = args()
const remoteDir = options['remote-dir'] || '/opt/most'
const remoteNode = options['remote-node'] || 'node'
const bootstrap = options.bootstrap ? options.bootstrap.split(',') : undefined
const stamp = Date.now()

function startWorker(where) {
  if (where === 'local') {
    const worker = fileURLToPath(new URL('./relay-worker.js', import.meta.url))
    return spawnWorkerCommand(process.execPath, [worker])
  }
  const host = where.replace(/^ssh:\/\//, '')
  return spawnWorkerCommand('ssh', [
    '-o',
    'BatchMode=yes',
    host,
    `${remoteNode} ${remoteDir}/scripts/relay-worker.js`,
  ])
}

function dataPath(where, name) {
  return where === 'local'
    ? path.join(os.tmpdir(), `most-real-${stamp}`, name)
    : `/tmp/most-real-${stamp}/${name}`
}

async function node(where, name, onStatus) {
  const worker = startWorker(where)
  if (onStatus) worker.statusListeners.push(onStatus)
  await worker.call('start', {
    dataPath: dataPath(where, name),
    downloadTimeout: DOWNLOAD_TIMEOUT,
    relayThrough: options.relay || '',
    ...(bootstrap ? { bootstrap } : {}),
  })
  return {
    call: worker.call,
    stop: async () => {
      await worker.call('stop').catch(() => {})
      if (worker.child.exitCode === null) worker.child.kill()
    },
  }
}

async function runOnce(run, log) {
  const k = 1
  const content = crypto.randomBytes(FILE_SIZE)
  const sha = crypto.createHash('sha256').update(content).digest('hex')
  const nodes = []
  try {
    const publisher = await node(options.publisher, `run-${run}-publisher`)
    nodes.push(publisher)
    const seed = await node(options.seed, `run-${run}-seed`)
    nodes.push(seed)
    const { cid, link } = await publisher.call('publish', {
      contentBase64: content.toString('base64'),
      name: `real-${run}.bin`,
    })
    log({ run, k, type: 'published', cid })
    const seedStart = Date.now()
    await seed.call('download', { link, timeout: DOWNLOAD_TIMEOUT })
    if ((await seed.call('sha256', { cid })) !== sha) {
      throw new Error('seed stored wrong bytes')
    }
    log({
      run,
      k,
      type: 'seed-up',
      seed: 0,
      seedMs: Date.now() - seedStart,
      seedPaths: (await seed.call('network')).paths,
    })
    await publisher.stop()
    nodes.splice(nodes.indexOf(publisher), 1)
    log({ run, k, type: 'publisher-stopped' })

    const fresh = await node(options.fresh, `run-${run}-fresh`, status =>
      log({ run, k, type: 'status', status })
    )
    nodes.push(fresh)
    log({ run, k, type: 'download-start' })
    try {
      await fresh.call('download', { link, timeout: DOWNLOAD_TIMEOUT })
      log({
        run,
        k,
        type: 'done',
        ok: (await fresh.call('sha256', { cid })) === sha,
        // Connections by path when the download finished; the engine does
        // not say which connection served the bytes.
        paths: (await fresh.call('network')).paths,
      })
    } catch (err) {
      log({
        run,
        k,
        type: 'done',
        ok: false,
        error: err.message.split('\n')[0],
      })
    }
  } catch (err) {
    log({ run, k, type: 'setup-error', error: err.message.split('\n')[0] })
  } finally {
    await Promise.allSettled(nodes.map(n => n.stop()))
  }
}

async function main() {
  for (const role of ['publisher', 'seed', 'fresh']) {
    if (!options[role]) throw new Error(`--${role} is required`)
  }
  const runs = Number(options.runs || 30)
  const out = fs.openSync(options.out || 'real-network.jsonl', 'a')
  const t0 = Date.now()
  const log = event =>
    fs.writeSync(out, `${JSON.stringify({ t: Date.now() - t0, ...event })}\n`)
  log({
    type: 'meta',
    condition: options.condition || 'real-cross',
    publisher: options.publisher,
    seed: options.seed,
    fresh: options.fresh,
    bootstrap: bootstrap || 'upstream',
    relay: options.relay || null,
    commit: options.commit || '',
  })
  for (let run = 0; run < runs; run += 1) await runOnce(run, log)
  fs.closeSync(out)
}

await main()
