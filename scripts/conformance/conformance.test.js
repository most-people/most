// Tests the conformance tool itself (docs/independent-implementation-design.md
// §3.4): it must pass against both reference cores and fail against subjects
// that break a requirement. Passing here does not count as third-party interop.
import { it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import createTestnet from 'hyperdht/testnet.js'
import { runConformance } from './run.js'
import { probeWithoutKey } from './cases.js'
import { createDesktopSubject, createMobileSubject } from './subjects.js'

async function setup(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-conf-test-'))
  const testnet = await createTestnet(3)
  const stops = []
  t.after(async () => {
    for (const stop of stops.reverse()) await stop().catch(() => {})
    await testnet.destroy()
    fs.rmSync(directory, { recursive: true, force: true })
  })
  return {
    directory,
    bootstrap: testnet.bootstrap.map(({ host, port }) => `${host}:${port}`),
    track(subject) {
      stops.push(() => subject.stop())
      return subject
    },
  }
}

function resultsOf(report) {
  return Object.fromEntries(report.cases.map(c => [c.name, c.result]))
}

for (const [kind, create] of [
  ['mobile', createMobileSubject],
  ['desktop', createDesktopSubject],
]) {
  it(
    `passes every case with the ${kind} reference core as the subject`,
    {
      timeout: 300000,
    },
    async t => {
      const env = await setup(t)
      const subject = env.track(
        await create({
          storagePath: path.join(env.directory, 'subject'),
          dataPath: path.join(env.directory, 'subject'),
          bootstrap: env.bootstrap,
        })
      )
      const out = path.join(env.directory, 'report')
      const report = await runConformance({
        bootstrap: env.bootstrap,
        out,
        subject,
        say: () => {},
      })
      assert.deepEqual(resultsOf(report), {
        'chat-auth': 'pass',
        'chat-reject': 'pass',
        'chat-receive': 'pass',
        'chat-send': 'pass',
        'file-download-relay': 'pass',
        'file-seed': 'pass',
        'file-bad-peer': 'pass',
      })
      const saved = JSON.parse(fs.readFileSync(path.join(out, 'report.json')))
      assert.equal(saved.subject.kind, `${kind}-reference`)
      assert.ok(fs.readFileSync(path.join(out, 'events.jsonl'), 'utf8').length)
    }
  )
}

it(
  'fails subjects that do not send, do not seed, or publish a wrong CID',
  {
    timeout: 300000,
  },
  async t => {
    const env = await setup(t)
    const real = env.track(
      await createMobileSubject({
        storagePath: path.join(env.directory, 'subject'),
        bootstrap: env.bootstrap,
      })
    )
    const broken = {
      ...real,
      kind: 'broken',
      // Shows the forged entry too, like a node that skips verification.
      async readMessages(handle) {
        const shown = await real.readMessages(handle)
        return shown.concat(
          shown
            .filter(text => text.startsWith('conf-valid-'))
            .map(text => text.replace('conf-valid-', 'conf-forged-'))
        )
      },
      // Claims success without sending anything.
      async sendMessages() {},
      // Claims a download it never made, so nothing is seeded.
      async download() {
        return true
      },
      // A link whose CID does not match the published bytes.
      async publish(name, bytes) {
        await real.publish(name, bytes)
        return 'most://bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku?filename=x'
      },
    }
    const report = await runConformance({
      bootstrap: env.bootstrap,
      out: path.join(env.directory, 'report'),
      subject: broken,
      timeoutMs: 8000,
      say: () => {},
    })
    assert.deepEqual(resultsOf(report), {
      'chat-auth': 'pass',
      'chat-reject': 'fail',
      'chat-receive': 'pass',
      'chat-send': 'fail',
      'file-download-relay': 'fail',
      'file-seed': 'fail',
      'file-bad-peer': 'fail',
    })
  }
)

// Control for chat-auth: the same probe with a valid proof must receive the
// hello, so a pass with a forged proof means the subject withheld it.
it(
  'receives the channel hello when the probe presents a valid proof',
  { timeout: 120000 },
  async t => {
    const env = await setup(t)
    const subject = env.track(
      await createMobileSubject({
        storagePath: path.join(env.directory, 'subject'),
        bootstrap: env.bootstrap,
      })
    )
    const handle = 'conformance-auth-control'
    await subject.join(handle)
    const ctx = { handle, bootstrap: env.bootstrap, authObserveMs: 8000 }
    const valid = await probeWithoutKey(ctx, { validProof: true })
    assert.ok(valid.challenged > 0, 'probe reached the subject')
    assert.ok(valid.hellos > 0, 'valid proof yields the hello')
    const forged = await probeWithoutKey(ctx)
    assert.ok(forged.challenged > 0)
    assert.equal(forged.hellos, 0)
  }
)
