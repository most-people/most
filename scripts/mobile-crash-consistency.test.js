// F3 crash consistency for the mobile core (app/backend/mobile-core.mjs), the
// counterpart of scripts/crash-consistency.test.js. A child process runs one
// publish or download and kills itself at the k-th persistence point; the
// parent restarts the core on the same storage and checks that holdings agree
// with what the core actually serves. The mobile core has no in-memory
// replication, so nodes talk over a local hyperdht testnet. Run with
// `npm run test:crash:mobile`.
import { after, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import Hyperswarm from 'hyperswarm'
import createTestnet from 'hyperdht/testnet.js'
import { MostBoxEngine } from '../server/src/index.js'
import { MobileP2PCore } from '../app/backend/mobile-core.mjs'

const SCRIPT = fileURLToPath(import.meta.url)
const MOBILE_CORE = fileURLToPath(
  new URL('../app/backend/mobile-core.mjs', import.meta.url)
)
// Each run gets its own bytes, so its CID topic has no stale announcements
// from earlier killed children.
const content = salt => {
  const bytes = Buffer.alloc(300 * 1024).map((_, i) => i % 251)
  bytes.write(`${salt}:${process.hrtime.bigint()}`)
  return bytes
}
const FILE_NAME = 'crash.bin'
const TIMEOUT = 30000

function mobileCore(storagePath, bootstrap) {
  return new MobileP2PCore({
    storagePath,
    createSwarm: options => new Hyperswarm({ ...options, bootstrap }),
  })
}

// ---------------------------------------------------------------------------
// Child: run one operation, recording persistence points or dying at one.
// ---------------------------------------------------------------------------

async function runChild() {
  const { scenario, dir, crashAt, tracePath, bootstrap, salt } = JSON.parse(
    process.env.MOST_CRASH_CHILD
  )
  const storagePath = path.join(dir, 'mobile')
  let tracing = false
  let count = 0

  const point = name => {
    if (!tracing) return
    if (count === crashAt) {
      fs.writeFileSync(path.join(dir, 'crashed-at'), name)
      process.kill(process.pid, 'SIGKILL')
    }
    count += 1
    if (tracePath) fs.appendFileSync(tracePath, `${name}\n`)
  }

  // Progress writes to transfers.json depend on timing, so a write is a
  // point only when the transfer's status, phase or message changes.
  let lastTransfer = ''
  const renameSync = fs.renameSync
  fs.renameSync = (from, to) => {
    const name = path.basename(String(to))
    if (name === 'transfers.json' && String(to).startsWith(storagePath)) {
      const [transfer] = JSON.parse(fs.readFileSync(from, 'utf8'))
      // "Downloaded to <path>" names a temp directory; drop the path.
      const label = transfer
        ? `${transfer.status}/${transfer.phase || ''}/${String(transfer.message).replace(/ to .*$/, '')}`
        : 'empty'
      if (label !== lastTransfer) {
        lastTransfer = label
        point(`transfers:${label}`)
      }
    } else if (String(to).startsWith(storagePath)) {
      point(`rename:${name}`)
    }
    return renameSync(from, to)
  }
  // The mobile core's own hyperdrive and hyperbee (app/node_modules).
  const Hyperbee = createRequire(
    createRequire(MOBILE_CORE).resolve('hyperdrive')
  )('hyperbee')
  const put = Hyperbee.prototype.put
  Hyperbee.prototype.put = async function (...args) {
    point('drive-entry:before')
    const result = await put.apply(this, args)
    point('drive-entry:after')
    return result
  }

  const core = mobileCore(storagePath, bootstrap)
  await core.start()

  if (scenario === 'publish') {
    tracing = true
    await core.publishFile({
      contentBase64: content(salt).toString('base64'),
      name: FILE_NAME,
    })
  } else {
    const seed = new MostBoxEngine({
      dataPath: path.join(dir, 'seed'),
      bootstrap,
    })
    await seed.start()
    const { link } = await seed.publishFile(content(salt), FILE_NAME)
    tracing = true
    await core.downloadLink({ link, timeout: TIMEOUT })
    tracing = false
    await seed.stop()
  }
  tracing = false
  await core.stop()
}

// ---------------------------------------------------------------------------
// Parent
// ---------------------------------------------------------------------------

let testnet = null

// Asynchronous on purpose: the testnet bootstrap nodes live in this process,
// so a blocking spawn would leave the child without a DHT.
function spawnChild(options) {
  return new Promise(resolve => {
    execFile(
      process.execPath,
      [SCRIPT],
      {
        env: {
          ...process.env,
          MOST_CRASH_CHILD: JSON.stringify({
            ...options,
            bootstrap: testnet.bootstrap,
          }),
        },
        encoding: 'utf8',
        timeout: 120000,
      },
      (error, stdout, stderr) =>
        resolve({ status: error ? (error.code ?? 1) : 0, stderr })
    )
  })
}

async function traceScenario(scenario) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'most-mcrash-trace-'))
  try {
    const tracePath = path.join(dir, 'trace')
    const result = await spawnChild({
      salt: `trace-${scenario}`,
      scenario,
      dir,
      crashAt: -1,
      tracePath,
    })
    assert.equal(result.status, 0, result.stderr)
    return fs.readFileSync(tracePath, 'utf8').trim().split('\n')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

async function waitForSettled(core) {
  const deadline = Date.now() + 15000
  while (Date.now() < deadline) {
    const pending = core
      .listHoldings()
      .filter(h => !['active', 'error'].includes(h.status))
    if (pending.length === 0) return
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  throw new Error('holdings did not settle after restart')
}

// Independent oracle: a fresh desktop engine downloads the CID over the DHT.
// downloadFile only succeeds after recomputing the CID, and the only seed
// left on the testnet is the restarted mobile core.
let probes = 0
async function assertServesCid(dir, cid) {
  const probe = new MostBoxEngine({
    dataPath: path.join(dir, `probe-${probes++}`),
    bootstrap: testnet.bootstrap,
  })
  await probe.start()
  try {
    await probe.downloadFile(`most://${cid}`, null, { timeout: TIMEOUT })
  } finally {
    await probe.stop()
  }
}

// Invariants after restart:
// - every holding reported active or locally available is served correctly
// - no transfer is still shown as running
async function checkConsistency(core, dir) {
  const violations = []
  const snapshot = core.getSnapshot()
  for (const holding of snapshot.holdings) {
    if (holding.status !== 'active' && !holding.localAvailable) continue
    try {
      await assertServesCid(dir, holding.cid)
    } catch (err) {
      violations.push(
        `${holding.cid} reported available but not served: ${err.message}`
      )
    }
  }
  for (const transfer of snapshot.transfers) {
    if (transfer.status === 'running') {
      violations.push(`transfer ${transfer.id} still running after restart`)
    }
  }
  return violations
}

// Files left in the downloads folder that no holding points at. A
// `<cid>.part` file is the resume cache of an interrupted download.
function strayDownloads(core, storagePath) {
  const downloads = path.join(storagePath, 'downloads')
  if (!fs.existsSync(downloads)) return []
  const held = new Set(
    core
      .getSnapshot()
      .holdings.map(h => h.localPath)
      .filter(Boolean)
      .map(p => path.resolve(p))
  )
  return fs
    .readdirSync(downloads)
    .filter(name => !held.has(path.resolve(downloads, name)))
}

async function crashAndCheck(scenario, crashAt) {
  const salt = `${scenario}-${crashAt}`
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'most-mcrash-'))
  const storagePath = path.join(dir, 'mobile')
  const nodes = []
  try {
    const result = await spawnChild({ scenario, dir, crashAt, salt })
    const crashedAt = fs.existsSync(path.join(dir, 'crashed-at'))
      ? fs.readFileSync(path.join(dir, 'crashed-at'), 'utf8')
      : null
    assert.ok(crashedAt, `child did not crash: ${result.stderr}`)

    const core = mobileCore(storagePath, testnet.bootstrap)
    nodes.push(core)
    await core.start()
    await waitForSettled(core)
    const violations = await checkConsistency(core, dir)
    const strayAfterCrash = strayDownloads(core, storagePath)
    // Only the resume cache of a download that is not held yet may remain.
    const held = new Set(core.listHoldings().map(h => h.cid))
    for (const name of strayAfterCrash) {
      const cid = /^(baf[a-z2-7]+)\.part$/.exec(name)?.[1]
      if (!cid || held.has(cid)) {
        violations.push(`unrecorded file left in downloads: ${name}`)
      }
    }

    // Recovery: repeating the operation must succeed and leave it seeding.
    let cid
    if (scenario === 'publish') {
      ;({
        holding: { cid },
      } = await core.publishFile({
        contentBase64: content(`${salt}-again`).toString('base64'),
        name: FILE_NAME,
      }))
    } else {
      const seed = new MostBoxEngine({
        dataPath: path.join(dir, 'seed-again'),
        bootstrap: testnet.bootstrap,
      })
      nodes.push(seed)
      await seed.start()
      const published = await seed.publishFile(
        content(`${salt}-again`),
        FILE_NAME
      )
      await core.downloadLink({ link: published.link, timeout: TIMEOUT })
      await seed.stop()
      nodes.pop()
      cid = published.cid
    }
    const holding = core.listHoldings().find(h => h.cid === cid)
    assert.equal(holding?.status, 'active', 'not seeding after recovery')
    await assertServesCid(dir, cid)

    return {
      crashedAt,
      violations,
      strayAfterCrash,
      strayAfterRecovery: strayDownloads(core, storagePath),
    }
  } finally {
    await Promise.allSettled(nodes.map(node => node.stop()))
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

if (process.env.MOST_CRASH_CHILD) {
  await runChild()
} else {
  testnet = await createTestnet(3)
  after(() => testnet.destroy())
  const traces = {}
  for (const scenario of ['publish', 'download']) {
    traces[scenario] = await traceScenario(scenario)
  }
  for (const scenario of ['publish', 'download']) {
    describe(`mobile core crash during ${scenario}`, () => {
      const points = traces[scenario]
      for (const [index, name] of points.entries()) {
        it(`#${index} before ${name}`, { timeout: 180000 }, async t => {
          const result = await crashAndCheck(scenario, index)
          t.diagnostic(JSON.stringify(result))
          assert.equal(result.crashedAt, name, 'crash point drifted from trace')
          assert.deepEqual(result.violations, [])
        })
      }
    })
  }
}
