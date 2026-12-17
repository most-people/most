import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { buildReport, checkTarget, evaluate, probe } from './check.js'

const fakeFetch =
  (status, body, delayMs = 0) =>
  async (_url, { signal }) => {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, delayMs)
      signal.addEventListener('abort', () => {
        clearTimeout(timer)
        reject(signal.reason)
      })
    })
    return new Response(body, { status })
  }

const options = {
  timeoutMs: 200,
  expectStatus: 403,
  expectBody: 'INVALID_INVITE',
}

describe('node monitor probe', () => {
  it('accepts the expected status and body', async () => {
    const result = await probe('https://node.test', {
      ...options,
      fetchImpl: fakeFetch(403, '{"code":"INVALID_INVITE"}'),
    })
    assert.equal(result.ok, true)
  })

  it('rejects a gateway error page', async () => {
    const result = await probe('https://node.test', {
      ...options,
      fetchImpl: fakeFetch(502, 'Bad Gateway'),
    })
    assert.equal(result.ok, false)
    assert.match(result.detail, /502/)
  })

  it('rejects the right status with the wrong body', async () => {
    const result = await probe('https://node.test', {
      ...options,
      fetchImpl: fakeFetch(403, 'Cloudflare challenge'),
    })
    assert.equal(result.ok, false)
  })

  it('reports a timeout when the node does not answer', async () => {
    const result = await probe('https://node.test', {
      ...options,
      fetchImpl: fakeFetch(403, '{"code":"INVALID_INVITE"}', 1000),
    })
    assert.equal(result.ok, false)
    assert.match(result.detail, /200 ms 内无响应/)
  })
})

describe('node monitor evaluate', () => {
  const ok = { ok: true, ms: 10 }
  const failed = { ok: false, ms: 10 }
  const slow = { ok: true, ms: 5000 }

  it('ignores a single failure out of three', () => {
    assert.equal(evaluate([ok, failed, ok], { slowMs: 3000 }).healthy, true)
  })

  it('alerts when most probes fail or are slow', () => {
    assert.equal(evaluate([ok, failed, slow], { slowMs: 3000 }).healthy, false)
    assert.equal(evaluate([slow, slow, ok], { slowMs: 3000 }).healthy, false)
  })
})

describe('node monitor checkTarget', () => {
  it('probes the configured number of times and builds a report', async () => {
    const outcome = await checkTarget('https://node.test', {
      ...options,
      attempts: 3,
      intervalMs: 0,
      slowMs: 3000,
      sleep: async () => {},
      fetchImpl: fakeFetch(502, 'Bad Gateway'),
    })
    assert.equal(outcome.total, 3)
    assert.equal(outcome.healthy, false)
    const report = buildReport('node', 'https://node.test', outcome, {
      slowMs: 3000,
    })
    assert.match(report, /3\/3 次探测失败/)
  })
})
