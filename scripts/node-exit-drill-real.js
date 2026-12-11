// Node exit drill over real machines (docs/data-custody-design.md stage 3,
// docs/acceptance.md "数据自管、备份与换节点"), following
// docs/backup-and-restore.md with only user-held material:
//
//   1. alice and bob use node A in remote mode (signed HTTP); alice creates a
//      private group, both post messages, alice publishes files;
//   2. alice saves an encrypted account backup and the file bytes (the
//      folder backup format) to this machine;
//   3. node A disappears for good: its process ends and its data directory
//      is deleted;
//   4. a clean client logs in with alice's username and password (new
//      device key) on fresh node B and restores from the saved material;
//   5. carol on fresh node C, which never saw A, joins with the group's join
//      value, must receive the whole history and a file from B, and carol
//      and alice exchange new messages.
//
// With --source device, step 2 is replaced by alice's existing device D (role
// --d): another node where she is logged in with account sync on, as clients
// do by default, which picks up the group, its history and the two files
// before A disappears. In step 4 the user only logs in on B; B gets the group
// and file list through account sync and the content from D, without any
// export or import. D then goes offline before carol joins, so C can only be
// served by B.
//
// Each role runs locally or over SSH (repository at --<role>-dir, node binary
// --<role>-node); remote nodes listen on 127.0.0.1 and are reached through an
// SSH tunnel, or with --<role>-listen <address> listen there and are reached
// directly with a per-run invite code, as a remote node. Oracles are the client's own records: the texts it signed, the
// bytes it published and a CID it computes itself. Every step is a JSON line
// in --out; the summary is recomputed with --summarize <log>.
//
//   node scripts/node-exit-drill-real.js --a ssh://root@nas --b ssh://root@srv \
//     --c local --a-dir /opt/drill --b-dir /opt/drill --bootstrap 203.0.113.1:49800 \
//     --runs 3 --out drill.jsonl
import { spawn, spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'
import {
  decryptAccountBackup,
  encryptAccountBackup,
} from '../server/src/utils/accountBackup.js'
import { buildAuthHeaders } from '../server/src/utils/auth.js'
import { createLoginSession } from '../server/src/utils/userIdentity.js'
import {
  encodeChannelCredential,
  resolveChannelHandle,
} from '../server/src/core/channelKeysV2.js'
import { calculateCid } from '../server/src/core/cid.js'
import { signedMessage } from '../server/tests/helpers/signedMessage.js'

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const SYNC_TIMEOUT = Number(process.env.DRILL_SYNC_TIMEOUT || 180000)

function parseArgs(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i += 2) out[argv[i].slice(2)] = argv[i + 1]
  return out
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex')

async function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
    server.on('error', reject)
  })
}

function sshHost(where) {
  return where.replace(/^ssh:\/\//, '')
}

/** Starts scripts/drill-node.js locally or over SSH and returns its base URL. */
async function startNode(options, role, stamp) {
  const where = options[role] || 'local'
  const remotePort = 19800 + Math.floor(Math.random() * 90)
  const bootstrap = options.bootstrap ? ['--bootstrap', options.bootstrap] : []
  let child
  let localPort
  let dataPath
  let baseHost = '127.0.0.1'
  const listen = options[`${role}-listen`]
  const invite = listen ? crypto.randomBytes(16).toString('hex') : null
  if (where === 'local') {
    localPort = await freePort()
    dataPath = path.join(os.tmpdir(), `most-exit-drill-${stamp}`, role)
    child = spawn(
      process.execPath,
      [
        path.join(ROOT, 'scripts/drill-node.js'),
        '--port',
        String(localPort),
        '--data',
        dataPath,
        ...bootstrap,
      ],
      { stdio: ['pipe', 'pipe', 'pipe'] }
    )
  } else {
    localPort = await freePort()
    dataPath = `/tmp/most-exit-drill-${stamp}/${role}`
    const dir = options[`${role}-dir`] || '/opt/most'
    const node = options[`${role}-node`] || 'node'
    const command = [
      `cd ${dir} &&`,
      `${node} scripts/drill-node.js --port ${remotePort} --data ${dataPath}`,
      ...bootstrap,
      ...(listen ? ['--listen', listen, '--invite', invite] : []),
    ].join(' ')
    if (listen) {
      baseHost = listen
      localPort = remotePort
    }
    const tunnel = listen
      ? []
      : [
          '-o',
          'ExitOnForwardFailure=yes',
          '-L',
          `127.0.0.1:${localPort}:127.0.0.1:${remotePort}`,
        ]
    child = spawn(
      'ssh',
      ['-o', 'BatchMode=yes', ...tunnel, sshHost(where), command],
      { stdio: ['pipe', 'pipe', 'pipe'] }
    )
  }
  const stderr = []
  child.stderr.on('data', chunk => stderr.push(String(chunk)))
  // Optional raw node output for diagnosis; not part of the evidence log.
  if (process.env.DRILL_NODE_LOGS) {
    const file = path.join(process.env.DRILL_NODE_LOGS, `${stamp}-${role}.log`)
    child.stdout.on('data', chunk => fs.appendFileSync(file, chunk))
    child.stderr.on('data', chunk => fs.appendFileSync(file, chunk))
  }
  const lines = readline.createInterface({ input: child.stdout })
  const ready = await new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`${role} did not start: ${stderr.join('')}`)),
      120000
    )
    lines.on('line', line => {
      try {
        const message = JSON.parse(line)
        if (message.ready) {
          clearTimeout(timer)
          resolve(message)
        }
      } catch {}
    })
    child.on('exit', code => {
      clearTimeout(timer)
      reject(new Error(`${role} exited (${code}): ${stderr.join('')}`))
    })
  })
  return {
    role,
    where,
    dataPath,
    remotePid: ready.pid,
    baseUrl: `http://${baseHost}:${localPort}`,
    invite,
    child,
    async stop() {
      if (child.exitCode !== null) return
      const exited = new Promise(resolve => child.once('exit', resolve))
      child.stdin.end()
      if (where === 'local') child.kill('SIGTERM')
      else setTimeout(() => child.kill('SIGTERM'), 15000)
      await Promise.race([exited, sleep(30000)])
    },
  }
}

/** A remote-mode client: one login session signing every request. */
function client(session, node) {
  const identity = session.identity
  const call = async (method, route, body, raw = false) => {
    const headers = new Headers(
      await buildAuthHeaders(identity, method, route.split('?')[0])
    )
    if (node.invite) headers.set('x-mostbox-invite', node.invite)
    let payload
    if (body instanceof FormData) payload = body
    else if (body !== undefined) {
      headers.set('Content-Type', 'application/json')
      payload = JSON.stringify(body)
    }
    const res = await fetch(`${node.baseUrl}${route}`, {
      method,
      headers,
      body: payload,
    })
    if (raw) return res
    const text = await res.text()
    let data
    try {
      data = JSON.parse(text)
    } catch {
      data = text
    }
    if (!res.ok) {
      throw new Error(
        `${method} ${route} → ${res.status} ${text.slice(0, 300)}`
      )
    }
    return data
  }
  return {
    address: identity.address.toLowerCase(),
    call,
    async send(handle, channelId, text) {
      const signed = await signedMessage(channelId, text, { identity })
      await call('POST', `/api/channels/${handle}/messages`, { signed })
    },
    async texts(handle) {
      const list = await call(
        'GET',
        `/api/channels/${handle}/messages?limit=1000`
      )
      return list.map(message => ({
        content: message.content,
        author: String(message.author || '').toLowerCase(),
      }))
    },
    async fileBytes(cid) {
      const res = await call(
        'GET',
        `/api/files/${cid}/download`,
        undefined,
        true
      )
      if (!res.ok) return null
      return Buffer.from(await res.arrayBuffer())
    },
  }
}

async function waitFor(check, timeoutMs = SYNC_TIMEOUT) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    try {
      if (await check()) return Date.now() - started
    } catch {}
    await sleep(1000)
  }
  return null
}

function hasAll(list, expected) {
  const seen = new Set(list.map(item => `${item.author}\n${item.content}`))
  return expected.filter(item => !seen.has(`${item.author}\n${item.content}`))
}

async function runOnce(run, options, log) {
  const stamp = `${Date.now()}-${run}`
  const seed = crypto.randomBytes(8).toString('hex')
  const event = (step, fields = {}) =>
    log({ run, seed, step, at: new Date().toISOString(), ...fields })
  const messages = Number(options.messages || 30)
  const deviceMode = options.source === 'device'
  const nodes = []
  const userDevice = fs.mkdtempSync(path.join(os.tmpdir(), 'most-user-device-'))
  try {
    // 1. Group life on node A.
    const nodeA = await startNode(options, 'a', stamp)
    nodes.push(nodeA)
    event('node-a-started', { where: nodeA.where })
    const username = `drill-${seed}`
    const password = crypto.randomBytes(12).toString('base64url')
    const aliceSession = await createLoginSession(username, password)
    const alice = client(aliceSession, nodeA)
    const bob = client(
      await createLoginSession(`drill-bob-${seed}`, `pw-${seed}`),
      nodeA
    )
    // Clients register account sync on every node by default
    // (src/lib/accountSync.ts, app/src/remoteNode/remoteCore.ts).
    const registerSync = (who, session) =>
      who.call('PUT', '/api/user/sync', { syncKey: session.identity.syncKey })
    if (deviceMode) await registerSync(alice, aliceSession)
    const handle = encodeChannelCredential(crypto.randomBytes(32))
    const channelId = resolveChannelHandle(handle).channelKey
    await alice.call('POST', '/api/channels', { name: handle, type: 'group' })
    await bob.call('POST', '/api/channels', { name: handle, type: 'group' })
    const sent = []
    for (let i = 0; i < messages; i++) {
      const author = i % 3 === 2 ? bob : alice
      const text = `${seed} m${i}`
      await author.send(handle, channelId, text)
      sent.push({ author: author.address, content: text })
    }
    const published = []
    for (const size of [0, 256 * 1024 + 1]) {
      const bytes = crypto.randomBytes(size)
      const form = new FormData()
      form.append('file', new Blob([bytes]), `drill-${seed}-${size}.bin`)
      const result = await alice.call('POST', '/api/publish', form)
      published.push({
        cid: result.cid,
        link: result.link,
        sha256: sha256(bytes),
        size,
      })
    }
    event('a-content', {
      messages: sent.length,
      files: published.map(({ cid, size }) => ({ cid, size })),
    })

    // 2 (device). alice's existing device D, logged in with the same account,
    // picks up the group through account sync and holds the history; she has
    // opened both attachments there, so D holds their bytes too.
    let nodeD = null
    if (deviceMode) {
      nodeD = await startNode(options, 'd', stamp)
      nodes.push(nodeD)
      const deviceSession = await createLoginSession(username, password)
      const device = client(deviceSession, nodeD)
      await registerSync(device, deviceSession)
      const channelMs = await waitFor(async () =>
        (await device.call('GET', '/api/channels')).some(
          item => item.channelId === handle
        )
      )
      let deviceMissing = sent
      const historyMs = await waitFor(async () => {
        deviceMissing = hasAll(await device.texts(handle), sent)
        return deviceMissing.length === 0
      })
      const deviceFiles = []
      for (const file of published) {
        await device.call('POST', '/api/download', { link: file.link })
        let bytes = null
        const ms = await waitFor(async () => {
          bytes = await device.fileBytes(file.cid)
          return Boolean(bytes)
        })
        deviceFiles.push({
          cid: file.cid,
          ms,
          bytesMatch: Boolean(bytes) && sha256(bytes) === file.sha256,
        })
      }
      event('device-synced', {
        where: nodeD.where,
        syncA: await alice.call('GET', '/api/user/sync'),
        syncD: await device.call('GET', '/api/user/sync'),
        channelMs,
        historyMs,
        missingMessages: deviceMissing.length,
        files: deviceFiles,
      })
    }

    // 2. Otherwise the user saves the backup and the file bytes on their own
    // device. In device mode nothing is saved: D is the only material besides
    // username and password.
    if (!deviceMode) {
      const payload = await alice.call('GET', '/api/user/export')
      fs.writeFileSync(
        path.join(userDevice, 'account.txt'),
        encryptAccountBackup(payload, aliceSession.danger)
      )
      fs.mkdirSync(path.join(userDevice, 'files'))
      for (const file of published) {
        const bytes = await alice.fileBytes(file.cid)
        if (bytes)
          fs.writeFileSync(path.join(userDevice, 'files', file.cid), bytes)
      }
      event('backup-saved', {
        summary: payload.summary,
        coreRecords: Object.values(payload.cores || {}).flat().length,
        bytes: fs.statSync(path.join(userDevice, 'account.txt')).size,
        filesSaved: fs.readdirSync(path.join(userDevice, 'files')).length,
      })
    }

    // 3. Node A is gone for good.
    await nodeA.stop()
    nodes.splice(nodes.indexOf(nodeA), 1)
    let dataDeleted
    if (nodeA.where === 'local') {
      fs.rmSync(nodeA.dataPath, { recursive: true, force: true })
      dataDeleted = !fs.existsSync(nodeA.dataPath)
    } else {
      // Kill whatever is left of the process, delete its data, and confirm
      // both by exit status.
      const pid = Number(nodeA.remotePid)
      dataDeleted =
        spawnSync('ssh', [
          '-o',
          'BatchMode=yes',
          sshHost(nodeA.where),
          `kill -9 ${pid} 2>/dev/null; sleep 1; rm -rf ${nodeA.dataPath}; ` +
            `test ! -e ${nodeA.dataPath} && ! kill -0 ${pid} 2>/dev/null`,
        ]).status === 0
    }
    const aGone = await fetch(`${nodeA.baseUrl}/api/node-id`).then(
      () => false,
      () => true
    )
    event('node-a-removed', { unreachable: aGone, dataDeleted })

    // 4. Clean client on fresh node B, using only the saved material.
    const nodeB = await startNode(options, 'b', stamp)
    nodes.push(nodeB)
    const restoredSession = await createLoginSession(username, password)
    const restored = client(restoredSession, nodeB)
    const sameIdentity =
      restored.address === alice.address &&
      restoredSession.identity.device.publicKey !==
        aliceSession.identity.device.publicKey
    const verifyFilesOnB = async () => {
      const results = []
      for (const file of published) {
        const bytes = await restored.fileBytes(file.cid)
        results.push({
          cid: file.cid,
          bytesMatch: Boolean(bytes) && sha256(bytes) === file.sha256,
          cidMatch:
            Boolean(bytes) &&
            (await calculateCid(bytes)).cid.toString() === file.cid,
        })
      }
      return results
    }
    if (deviceMode) {
      // Logging in is all the user does: B learns the group and the file list
      // from D through account sync, replicates the history from D, and the
      // user opens each file from the synced list, fetched from D by CID.
      await registerSync(restored, restoredSession)
      const channelMs = await waitFor(async () =>
        (await restored.call('GET', '/api/channels')).some(
          item => item.channelId === handle
        )
      )
      let missingOnB = sent
      const historyMs = await waitFor(async () => {
        missingOnB = hasAll(await restored.texts(handle), sent)
        return missingOnB.length === 0
      })
      let fileList = []
      const fileListMs = await waitFor(async () => {
        fileList = await restored.call('GET', '/api/files')
        return published.every(file =>
          fileList.some(item => item.cid === file.cid)
        )
      })
      const fileMs = []
      for (const file of published) {
        const record = fileList.find(item => item.cid === file.cid)
        const link = record?.link || file.link
        await restored.call('POST', '/api/download', { link })
        fileMs.push(
          await waitFor(async () => Boolean(await restored.fileBytes(file.cid)))
        )
      }
      const channels = await restored.call('GET', '/api/channels')
      const bNetwork = await restored.call('GET', '/api/network-status')
      event('restored-on-b', {
        where: nodeB.where,
        source: 'device',
        syncB: await restored.call('GET', '/api/user/sync'),
        sameIdentity,
        channelMs,
        historyMs,
        fileListMs,
        fileMs,
        bPaths: bNetwork.paths,
        joinValueKept: channels.some(item => item.channelId === handle),
        missingMessages: missingOnB.length,
        files: await verifyFilesOnB(),
      })
      // The existing device goes offline, so whatever C gets next can only
      // come from B.
      await nodeD.stop()
      nodes.splice(nodes.indexOf(nodeD), 1)
      const dGone = await fetch(`${nodeD.baseUrl}/api/node-id`).then(
        () => false,
        () => true
      )
      event('device-offline', { unreachable: dGone })
    } else {
      const backup = decryptAccountBackup(
        fs.readFileSync(path.join(userDevice, 'account.txt'), 'utf8'),
        restoredSession.danger
      )
      const { result: imported } = await restored.call(
        'POST',
        '/api/user/import',
        backup
      )
      const fileResults = []
      for (const file of published) {
        const form = new FormData()
        form.append(
          'file',
          new Blob([fs.readFileSync(path.join(userDevice, 'files', file.cid))]),
          file.cid
        )
        const res = await restored.call(
          'POST',
          `/api/user/import/files/${file.cid}`,
          form,
          true
        )
        fileResults.push({ cid: file.cid, status: res.status })
      }
      const channels = await restored.call('GET', '/api/channels')
      const missingOnB = hasAll(await restored.texts(handle), sent)
      event('restored-on-b', {
        where: nodeB.where,
        source: 'backup',
        sameIdentity,
        imported: {
          entriesVerified: imported.entriesVerified,
          entriesRestored: imported.entriesRestored,
          entriesRejected: imported.entriesRejected,
          coreBlocksRestored: imported.coreBlocksRestored,
          coreBlocksRejected: imported.coreBlocksRejected,
        },
        fileUploads: fileResults,
        joinValueKept: channels.some(item => item.channelId === handle),
        missingMessages: missingOnB.length,
        files: await verifyFilesOnB(),
      })
    }

    // 5. carol, who never saw node A, joins through B and keeps talking.
    const nodeC = await startNode(options, 'c', stamp)
    nodes.push(nodeC)
    const carol = client(
      await createLoginSession(`drill-carol-${seed}`, `pw-${seed}`),
      nodeC
    )
    await carol.call('POST', '/api/channels', { name: handle, type: 'group' })
    let carolMissing = sent
    const historyMs = await waitFor(async () => {
      carolMissing = hasAll(await carol.texts(handle), sent)
      return carolMissing.length === 0
    })
    const fromCarol = { author: carol.address, content: `${seed} carol` }
    await carol.send(handle, channelId, fromCarol.content)
    const carolToAliceMs = await waitFor(
      async () => hasAll(await restored.texts(handle), [fromCarol]).length === 0
    )
    const fromAlice = { author: alice.address, content: `${seed} alice-after` }
    await restored.send(handle, channelId, fromAlice.content)
    const aliceToCarolMs = await waitFor(
      async () => hasAll(await carol.texts(handle), [fromAlice]).length === 0
    )
    const relayFile = published[1]
    await carol.call('POST', '/api/download', { link: relayFile.link })
    let carolBytes = null
    const fileMs = await waitFor(async () => {
      carolBytes = await carol.fileBytes(relayFile.cid)
      return Boolean(carolBytes)
    })
    // Connection paths C observed (open/lan/holepunch/direct/relay), as the
    // node records them per connection.
    const cNetwork = await carol.call('GET', '/api/network-status')
    event('new-member-on-c', {
      where: nodeC.where,
      cPaths: cNetwork.paths,
      historyMs,
      missingMessages: carolMissing.length,
      missing: carolMissing.map(item => item.content),
      carolToAliceMs,
      aliceToCarolMs,
      fileMs,
      fileCidMatch:
        Boolean(carolBytes) &&
        (await calculateCid(carolBytes)).cid.toString() === relayFile.cid,
    })
  } catch (error) {
    event('error', {
      message: error.message,
      cause: error.cause?.code || error.cause?.message,
    })
  } finally {
    await Promise.allSettled(nodes.map(node => node.stop()))
    fs.rmSync(path.join(os.tmpdir(), `most-exit-drill-${stamp}`), {
      recursive: true,
      force: true,
    })
    fs.rmSync(userDevice, { recursive: true, force: true })
  }
}

/** Pass/fail per run, recomputed from the raw log only. */
export function summarize(lines) {
  const runs = new Map()
  for (const line of lines) {
    if (line.run === undefined) continue
    if (!runs.has(line.run)) runs.set(line.run, {})
    runs.get(line.run)[line.step] = line
  }
  const results = []
  for (const [run, steps] of runs) {
    const b = steps['restored-on-b']
    const c = steps['new-member-on-c']
    const d = steps['device-synced']
    const fromDevice = b?.source === 'device'
    const sourceChecks = fromDevice
      ? {
          deviceHadAll:
            d?.missingMessages === 0 &&
            Boolean(d?.files?.length) &&
            d.files.every(file => file.bytesMatch),
          deviceOfflineBeforeC: steps['device-offline']?.unreachable === true,
        }
      : {
          noRejected:
            b?.imported?.entriesRejected === 0 &&
            b?.imported?.coreBlocksRejected === 0,
        }
    const checks = {
      ...sourceChecks,
      aRemoved:
        steps['node-a-removed']?.unreachable === true &&
        steps['node-a-removed']?.dataDeleted === true,
      sameIdentity: b?.sameIdentity === true,
      joinValueKept: b?.joinValueKept === true,
      historyOnB: b?.missingMessages === 0,
      filesOnB:
        Boolean(b?.files?.length) &&
        b.files.every(file => file.bytesMatch && file.cidMatch),
      historyOnC: c?.missingMessages === 0 && c?.historyMs !== null,
      twoWay: c?.carolToAliceMs != null && c?.aliceToCarolMs != null,
      fileOnC: c?.fileCidMatch === true,
    }
    results.push({
      run,
      source: fromDevice ? 'device' : 'backup',
      pass: !steps.error && Object.values(checks).every(Boolean),
      checks,
      error: steps.error?.message,
      historyMs: c?.historyMs ?? null,
      fileMs: c?.fileMs ?? null,
    })
  }
  return results
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  if (options.summarize) {
    const raw = fs.readFileSync(options.summarize)
    const lines = (
      options.summarize.endsWith('.gz') ? zlib.gunzipSync(raw) : raw
    )
      .toString('utf8')
      .split('\n')
      .filter(Boolean)
      .map(line => JSON.parse(line))
    const results = summarize(lines)
    for (const result of results) console.log(JSON.stringify(result))
    const passed = results.filter(result => result.pass).length
    console.log(`passed ${passed}/${results.length}`)
    return
  }
  const out = options.out || `exit-drill-${Date.now()}.jsonl`
  const log = line => {
    fs.appendFileSync(out, `${JSON.stringify(line)}\n`)
    console.log(JSON.stringify(line))
  }
  log({
    step: 'config',
    a: options.a || 'local',
    b: options.b || 'local',
    c: options.c || 'local',
    ...(options.source === 'device' ? { d: options.d || 'local' } : {}),
    source: options.source === 'device' ? 'device' : 'backup',
    bootstrap: options.bootstrap || 'upstream',
    messages: Number(options.messages || 30),
    commit: spawnSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT })
      .stdout?.toString()
      .trim(),
  })
  const runs = Number(options.runs || 1)
  for (let run = 1; run <= runs; run++) await runOnce(run, options, log)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().then(
    () => process.exit(0),
    error => {
      console.error(error)
      process.exit(1)
    }
  )
}
