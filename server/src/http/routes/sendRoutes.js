// Quick send (docs/protocol/v2/chat.md §8.4): text and files between the
// devices signed in to the caller's account. Every route needs a login; the
// account's items are sealed with its sync key, so one account never sees
// another's, even on a shared node. The page polls GET /api/send.
import { ValidationError } from '../../utils/errors.js'
import { errorJson } from '../errors.js'

function sendError(c, error) {
  if (error.code === 'ACCOUNT_SYNC_REQUIRED') {
    return c.json({ error: error.message, code: error.code }, 409)
  }
  return errorJson(c, error)
}

async function readBody(c) {
  let body
  try {
    body = await c.req.json()
  } catch {
    throw new ValidationError('Request body must be valid JSON')
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ValidationError('Request body must be an object')
  }
  return body
}

export function registerSendRoutes(app, { engine }) {
  const run = handler => async c => {
    try {
      return await handler(c, c.get('userAddress'))
    } catch (error) {
      return sendError(c, error)
    }
  }

  app.get(
    '/api/send',
    run((c, owner) => {
      const page = engine.listQuickSend(owner, {
        before: c.req.query('before'),
        limit: c.req.query('limit'),
      })
      return c.json({ success: true, ...page })
    })
  )

  app.post(
    '/api/send',
    run(async (c, owner) => {
      const body = await readBody(c)
      // Sent from a browser: the node shows it as "web".
      const item = await engine.sendQuickSend(owner, {
        text: body.text,
        cid: body.cid,
        platform: 'web',
      })
      return c.json({ success: true, item }, 201)
    })
  )

  app.delete(
    '/api/send/:id',
    run(async (c, owner) => {
      await engine.deleteQuickSend(owner, c.req.param('id'))
      return c.json({ success: true })
    })
  )
}
