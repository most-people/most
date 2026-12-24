// Random-match Gomoku (docs/protocol/v2/gomoku.md). Each signed-in user of
// this node has their own game; the page polls GET /api/games/gomoku.
import { ValidationError } from '../../utils/errors.js'
import { errorJson } from '../errors.js'

const STATUS_BY_CODE = {
  NOT_MATCHED: 409,
  NOT_YOUR_TURN: 409,
  GAME_OVER: 409,
  GAME_IN_PROGRESS: 409,
  ILLEGAL_MOVE: 400,
  RATE_LIMITED: 429,
  GOMOKU_BUSY: 503,
  LOGIN_REQUIRED: 401,
  STOPPED: 503,
}

function gomokuError(c, error) {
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

export function registerGomokuRoutes(app, { engine }) {
  const run = handler => async c => {
    try {
      return await handler(c, c.get('userAddress'))
    } catch (error) {
      return gomokuError(c, error)
    }
  }
  const state = (c, gomoku, status = 200) =>
    c.json({ success: true, gomoku }, status)
  // start and next take an optional { mode }; an empty body keeps the mode.
  const readMode = async c => {
    const text = await c.req.text()
    if (!text.trim()) return undefined
    let body
    try {
      body = JSON.parse(text)
    } catch {
      throw new ValidationError('Request body must be valid JSON')
    }
    return body && typeof body === 'object' ? body.mode : undefined
  }

  app.get(
    '/api/games/gomoku',
    run((c, owner) => state(c, engine.getGomoku(owner)))
  )

  app.post(
    '/api/games/gomoku/start',
    run(async (c, owner) =>
      state(c, engine.startGomoku(owner, await readMode(c)))
    )
  )

  app.post(
    '/api/games/gomoku/next',
    run(async (c, owner) =>
      state(c, engine.nextGomoku(owner, await readMode(c)))
    )
  )

  app.post(
    '/api/games/gomoku/leave',
    run((c, owner) => state(c, engine.leaveGomoku(owner)))
  )

  app.post(
    '/api/games/gomoku/block',
    run((c, owner) => state(c, engine.blockGomoku(owner)))
  )

  app.post(
    '/api/games/gomoku/moves',
    run(async (c, owner) => {
      const body = await readBody(c)
      return state(c, engine.playGomokuMove(owner, body.cell))
    })
  )

  app.post(
    '/api/games/gomoku/messages',
    run(async (c, owner) => {
      const body = await readBody(c)
      const message = engine.sendGomokuMessage(owner, body.text)
      return c.json({ success: true, message }, 201)
    })
  )
}
