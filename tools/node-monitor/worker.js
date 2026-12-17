import { EmailMessage } from 'cloudflare:email'
import { buildReport, checkTarget } from './check.js'

/**
 * Cloudflare Worker：按 Cron 检测节点，异常时发邮件。异常持续期间每次检测都会发信。
 *
 * 配置（wrangler secret / vars）：
 * - TARGET_URL     要探测的地址
 * - TARGET_NAME    邮件里显示的名称
 * - ALERT_FROM     发件地址，须在已启用 Email Routing 的域名下
 * - ALERT_TO       收件地址，须是已验证的 Email Routing 目标地址
 * - EXPECT_STATUS  期望的 HTTP 状态码
 * - EXPECT_BODY    期望响应中包含的文本，可留空
 * - TRIGGER_TOKEN  手动触发用的令牌
 */

const SLOW_MS = 3000
const PROBE = {
  attempts: 3,
  intervalMs: 5000,
  timeoutMs: 10000,
  slowMs: SLOW_MS,
}

function base64Utf8(text) {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function buildMime({ from, to, subject, text }) {
  const domain = from.split('@')[1]
  return [
    `From: MostBox Monitor <${from}>`,
    `To: ${to}`,
    `Subject: =?UTF-8?B?${base64Utf8(subject)}?=`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${crypto.randomUUID()}@${domain}>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    base64Utf8(text).replace(/.{76}/g, '$&\r\n'),
  ].join('\r\n')
}

async function sendMail(env, subject, text) {
  const raw = buildMime({
    from: env.ALERT_FROM,
    to: env.ALERT_TO,
    subject,
    text,
  })
  await env.MAILER.send(new EmailMessage(env.ALERT_FROM, env.ALERT_TO, raw))
}

async function run(env, { forceMail = false } = {}) {
  const name = env.TARGET_NAME || env.TARGET_URL
  const outcome = await checkTarget(env.TARGET_URL, {
    ...PROBE,
    expectStatus: Number(env.EXPECT_STATUS) || 200,
    expectBody: env.EXPECT_BODY || '',
  })
  const report = buildReport(name, env.TARGET_URL, outcome, PROBE)
  console.log(report)
  if (!outcome.healthy) {
    await sendMail(env, `【报警】${name} 服务异常`, report)
  } else if (forceMail) {
    await sendMail(env, `【测试】${name} 监控邮件`, report)
  }
  return { ...outcome, report }
}

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(run(env))
  },

  // 手动触发：GET /?token=<TRIGGER_TOKEN>，加 &mail=1 时即使正常也发一封测试邮件。
  async fetch(request, env) {
    const url = new URL(request.url)
    const token = url.searchParams.get('token')
    if (!env.TRIGGER_TOKEN || token !== env.TRIGGER_TOKEN) {
      return new Response('Not found', { status: 404 })
    }
    const result = await run(env, { forceMail: url.searchParams.has('mail') })
    return Response.json({ healthy: result.healthy, report: result.report })
  },
}
