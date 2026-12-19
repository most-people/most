#!/usr/bin/env node
// MostBox conformance tool (docs/independent-implementation-design.md §3).
//
//   npm run conformance -- --local-bootstrap
//   npm run conformance -- --bootstrap 192.0.2.10:49800 --out ./report
//   npm run conformance -- --local-bootstrap --case chat-send
//
// A reference node joins the given DHT bootstrap and acts as the peer of the
// node under test, which the operator runs and drives. `--subject desktop` or
// `--subject mobile` uses a reference core as the subject to test the tool.
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { CASE_NAMES, runCases } from './cases.js'
import {
  createDesktopSubject,
  createMobileSubject,
  createOperatorSubject,
  subjectDir,
} from './subjects.js'

const TOOL_VERSION = 1
const ROOT = fileURLToPath(new URL('../..', import.meta.url))

function commitOf() {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT })
      .toString()
      .trim()
  } catch {
    return ''
  }
}

async function startLocalBootstrap(port) {
  const DHT = createRequire(import.meta.url)('hyperdht')
  const node = DHT.bootstrapper(port, '127.0.0.1')
  await node.ready()
  return { address: `127.0.0.1:${port}`, stop: () => node.destroy() }
}

/**
 * Runs the selected cases and writes report.json and events.jsonl to `out`.
 * Returns the report.
 */
export async function runConformance({
  bootstrap,
  out,
  cases = CASE_NAMES,
  subject,
  subjectInfo = {},
  timeoutMs,
  say = text => process.stdout.write(`${text}\n`),
}) {
  const workdir = fs.mkdtempSync(path.join(os.tmpdir(), 'most-conformance-'))
  fs.mkdirSync(out, { recursive: true })
  const eventsPath = path.join(out, 'events.jsonl')
  fs.writeFileSync(eventsPath, '')
  const ctx = {
    bootstrap,
    workdir,
    subject,
    handle: `conformance-${randomBytes(4).toString('hex')}`,
    nonce: randomBytes(4).toString('hex'),
    cleanup: [],
    timeoutMs,
    say,
    log(caseName, event, data) {
      fs.appendFileSync(
        eventsPath,
        JSON.stringify({ t: Date.now(), case: caseName, event, data }) + '\n'
      )
    },
  }
  const report = {
    tool: { version: TOOL_VERSION, commit: commitOf() },
    reference: {
      package: JSON.parse(
        fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')
      ).version,
      node: process.version,
      platform: `${process.platform}-${process.arch}`,
    },
    startedAt: new Date().toISOString(),
    bootstrap,
    channel: ctx.handle,
    subject: { kind: subject.kind, ...subjectInfo },
    cases: [],
  }
  try {
    report.cases = await runCases(ctx, cases)
  } finally {
    for (const stop of ctx.cleanup.reverse()) {
      await Promise.resolve()
        .then(stop)
        .catch(() => {})
    }
    fs.rmSync(workdir, { recursive: true, force: true })
  }
  report.finishedAt = new Date().toISOString()
  fs.writeFileSync(
    path.join(out, 'report.json'),
    JSON.stringify(report, null, 2) + '\n'
  )
  return report
}

function parseArgs(argv) {
  const args = { cases: [], localBootstrapPort: 0, info: {} }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    const next = () => argv[++i]
    if (arg === '--bootstrap') args.bootstrap = next()
    else if (arg === '--local-bootstrap') args.localBootstrapPort = 49800
    else if (arg === '--local-bootstrap-port')
      args.localBootstrapPort = Number(next())
    else if (arg === '--out') args.out = next()
    else if (arg === '--case') args.cases.push(next())
    else if (arg === '--subject') args.subject = next()
    else if (arg === '--name') args.name = next()
    else if (arg === '--info') {
      const [key, ...rest] = String(next() || '').split('=')
      if (!key || rest.length === 0) throw new Error('--info expects key=value')
      args.info[key] = rest.join('=')
    } else throw new Error(`Unknown argument: ${arg}`)
  }
  return args
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const unknown = args.cases.filter(name => !CASE_NAMES.includes(name))
  if (unknown.length > 0) throw new Error(`Unknown case: ${unknown.join(', ')}`)
  let local = null
  if (args.localBootstrapPort) {
    local = await startLocalBootstrap(args.localBootstrapPort)
    console.log(`本地引导节点：${local.address}（被测节点请配置它）`)
  }
  const bootstrap = [args.bootstrap || local?.address].filter(Boolean)
  if (bootstrap.length === 0) {
    throw new Error('Pass --bootstrap <host:port> or --local-bootstrap')
  }
  const out =
    args.out ||
    path.join(process.cwd(), `conformance-report-${Date.now().toString(36)}`)
  const workRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'most-subject-'))
  let subject
  if (args.subject === 'desktop') {
    subject = await createDesktopSubject({
      dataPath: subjectDir(workRoot, 'desktop'),
      bootstrap,
    })
  } else if (args.subject === 'mobile') {
    subject = await createMobileSubject({
      storagePath: subjectDir(workRoot, 'mobile'),
      bootstrap,
    })
  } else {
    subject = createOperatorSubject()
  }
  try {
    const report = await runConformance({
      bootstrap,
      out,
      cases: args.cases.length ? args.cases : CASE_NAMES,
      subject,
      subjectInfo: { name: args.name || '', ...args.info },
    })
    for (const entry of report.cases) {
      console.log(
        `${entry.result.padEnd(7)} ${entry.name} (${entry.mode}) ${entry.detail || ''}`
      )
    }
    console.log(`报告：${path.join(out, 'report.json')}`)
    process.exitCode = report.cases.every(entry => entry.result === 'pass')
      ? 0
      : 1
  } finally {
    await subject.stop()
    await local?.stop()
    fs.rmSync(workRoot, { recursive: true, force: true })
  }
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === path.resolve(process.argv[1])
) {
  main().catch(error => {
    console.error(error.message)
    process.exitCode = 2
  })
}
