// Stranger chat (docs/protocol/v2/strangers.md). Each signed-in user of this
// node has their own chat; the page polls GET /api/strangers.
import { ValidationError } from '../../utils/errors.js'
import { errorJson } from '../errors.js'

const STATUS_BY_CODE = {
  NOT_MATCHED: 409,
  STRANGERS_BUSY: 503,
  LOGIN_REQUIRED: 401,
  STOPPED: 503,
}

function strangersError(c, error) {
  const status = STATUS_BY_CODE[error.code]
  if (status) return c.json({ error: error.message, code: error.code }, status)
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

export function registerStrangersRoutes(app, { engine }) {
  const run = handler => async c => {
    try {
      return await handler(c, c.get('userAddress'))
    } catch (error) {
      return strangersError(c, error)
    }
  }

  app.get(
    '/api/strangers',
    run((c, owner) =>
      c.json({ success: true, strangers: engine.getStrangers(owner) })
    )
  )

  app.post(
    '/api/strangers/start',
    run((c, owner) =>
      c.json({ success: true, strangers: engine.startStrangers(owner) })
    )
  )

  app.post(
    '/api/strangers/next',
    run((c, owner) =>
      c.json({ success: true, strangers: engine.nextStranger(owner) })
    )
  )

  app.post(
    '/api/strangers/leave',
    run((c, owner) =>
      c.json({ success: true, strangers: engine.leaveStrangers(owner) })
    )
  )

  app.post(
    '/api/strangers/messages',
    run(async (c, owner) => {
      const body = await readBody(c)
      const message = engine.sendStrangerMessage(owner, body.text)
      return c.json({ success: true, message }, 201)
    })
  )
}
