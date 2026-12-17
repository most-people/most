/**
 * 节点可用性检测：对目标地址连续探测几次，多数失败或过慢即判定异常。
 * 不依赖 Workers 运行时，便于用 node:test 测试。
 */

/**
 * @param {string} url
 * @param {{ timeoutMs: number, expectStatus: number, expectBody?: string, fetchImpl?: typeof fetch }} options
 */
export async function probe(url, options) {
  const { timeoutMs, expectStatus, expectBody, fetchImpl = fetch } = options
  const started = Date.now()
  try {
    const res = await fetchImpl(url, {
      headers: { 'user-agent': 'mostbox-node-monitor' },
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    })
    const text = await res.text()
    const ms = Date.now() - started
    const ok =
      res.status === expectStatus && (!expectBody || text.includes(expectBody))
    return {
      ok,
      status: res.status,
      ms,
      detail: ok ? '' : `HTTP ${res.status}：${text.slice(0, 200)}`,
    }
  } catch (err) {
    const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError'
    return {
      ok: false,
      status: 0,
      ms: Date.now() - started,
      detail: timedOut
        ? `${timeoutMs} ms 内无响应`
        : String(err?.message || err),
    }
  }
}

/**
 * 失败或慢于 slowMs 的探测过半即异常；只有单次抖动不报警。
 * @param {Array<{ ok: boolean, ms: number }>} results
 * @param {{ slowMs: number }} options
 */
export function evaluate(results, { slowMs }) {
  const bad = results.filter(result => !result.ok || result.ms > slowMs)
  return {
    healthy: bad.length * 2 < results.length,
    badCount: bad.length,
    total: results.length,
  }
}

/**
 * @param {string} url
 * @param {{ attempts: number, intervalMs: number, timeoutMs: number, slowMs: number, expectStatus: number, expectBody?: string, fetchImpl?: typeof fetch, sleep?: (ms: number) => Promise<void> }} options
 */
export async function checkTarget(url, options) {
  const {
    attempts,
    intervalMs,
    sleep = ms => new Promise(resolve => setTimeout(resolve, ms)),
  } = options
  const results = []
  for (let i = 0; i < attempts; i++) {
    if (i > 0) await sleep(intervalMs)
    results.push(await probe(url, options))
  }
  return { ...evaluate(results, options), results }
}

/** 北京时间，便于邮件阅读。 */
export function formatBeijingTime(date = new Date()) {
  return new Date(date.getTime() + 8 * 3600 * 1000)
    .toISOString()
    .replace('T', ' ')
    .slice(0, 19)
}

export function buildReport(name, url, outcome, { slowMs }, date = new Date()) {
  const lines = [
    `目标：${name}`,
    `地址：${url}`,
    `时间：${formatBeijingTime(date)}（北京时间）`,
    `结果：${outcome.badCount}/${outcome.total} 次探测失败或超过 ${slowMs} ms`,
    '',
    ...outcome.results.map(
      (result, index) =>
        `#${index + 1} ${result.ok ? '成功' : '失败'} ${result.ms} ms` +
        (result.detail ? ` ${result.detail}` : '')
    ),
  ]
  return lines.join('\n')
}
