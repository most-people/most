// Device pairing (docs/protocol/v2/connection.md §4). Pairing state is one per
// node, so starting or cancelling a session and unpairing are loopback-only
// (isPairAdminApi in routePolicy.js); any client may read it, ping and send
// offers.
import { ValidationError } from '../../utils/errors.js'
import { errorJson } from '../errors.js'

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

function pairStatus(error) {
  if (error.code === 'PEER_OFFLINE') return 409
  if (error.code === 'PING_TIMEOUT') return 504
  return null
}

function pairError(c, error) {
  const status = pairStatus(error)
  if (status) return c.json({ error: error.message, code: error.code }, status)
  return errorJson(c, error)
}

export function registerPairRoutes(app, { engine }) {
  app.get('/api/pair', c => {
    try {
      return c.json({ success: true, pairing: engine.getPairing() })
    } catch (error) {
      return pairError(c, error)
    }
  })

  app.post('/api/pair/session', async c => {
    try {
      const body = await readBody(c)
      const session = engine.startPairing({ role: body.role, code: body.code })
      return c.json({ success: true, session }, 202)
    } catch (error) {
      return pairError(c, error)
    }
  })

  app.delete('/api/pair/session', c => {
    try {
      return c.json({ success: true, session: engine.cancelPairing() })
    } catch (error) {
      return pairError(c, error)
    }
  })

  app.delete('/api/pair/devices/:key', c => {
    try {
      engine.unpairDevice(c.req.param('key'))
      return c.json({ success: true })
    } catch (error) {
      return pairError(c, error)
    }
  })

  app.post('/api/pair/devices/:key/ping', async c => {
    try {
      const rttMs = await engine.pingPairedDevice(c.req.param('key'))
      return c.json({ success: true, rttMs })
    } catch (error) {
      return pairError(c, error)
    }
  })

  app.post('/api/pair/devices/:key/offers', async c => {
    try {
      const body = await readBody(c)
      const offer = engine.sendPairOffer(c.req.param('key'), {
        link: body.link,
        size: body.size,
      })
      return c.json({ success: true, offer }, 201)
    } catch (error) {
      return pairError(c, error)
    }
  })

  app.delete('/api/pair/offers/:id', c => {
    try {
      engine.dismissPairOffer(c.req.param('id'))
      return c.json({ success: true })
    } catch (error) {
      return pairError(c, error)
    }
  })
}
