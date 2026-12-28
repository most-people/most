import fs from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { verifyAuthHeader } from '../utils/auth.js'
import {
  DEFAULT_NODE_HOST,
  DEFAULT_NODE_PORT,
  createNodeConfigStore,
  normalizeRemoteInvites,
} from '../node/config.js'
import { createNodeLogger } from '../node/logs.js'
import { createAdminPassword } from './adminPassword.js'
import {
  getAllowedOrigins,
  getInvalidInviteResponse,
  getRequestPath,
  hasValidInvite,
  isAllowedRequestOrigin,
  isLocalRequest,
  isLocalUpgradeRequest,
  isPublicListenHost,
  isRemoteAccessRequest,
} from './access.js'
import { buildNodeStatus, withoutHoldings } from './nodeStatus.js'
import {
  isPublicFileDownloadPath,
  requiresUserAuth,
  isAdminAccessApi,
  isAdminApi,
  isAdminLoginApi,
} from './routePolicy.js'
import { registerStaticRoutes } from './staticFiles.js'
import { registerChannelRoutes } from './routes/channelRoutes.js'
import { registerFileRoutes } from './routes/fileRoutes.js'
import { registerNodeRoutes } from './routes/nodeRoutes.js'
import { registerSeedRoutes } from './routes/seedRoutes.js'
import { registerGomokuRoutes } from './routes/gomokuRoutes.js'
import { registerSendRoutes } from './routes/sendRoutes.js'
import { createDownloadTaskRegistry } from './downloadTasks.js'

export { UPLOAD_TMP_DIR } from './uploads.js'

// --- 配置 ---
const defaultConfigStore = createNodeConfigStore()
const CONFIG_DIR = defaultConfigStore.configDir
const PORT = DEFAULT_NODE_PORT
const HOST = DEFAULT_NODE_HOST

export function getDataPath(configStore = defaultConfigStore) {
  return configStore.getDataPath()
}

// Events about the whole node, for its administrator only.
const ADMIN_EVENTS = new Set(['node:log', 'node:logs:cleared', 'seed:metrics'])
// Events about one account's files, for that account and the administrator.
const OWNER_EVENT_PREFIXES = ['publish:', 'download:', 'user:']

function normalizeAddress(value) {
  return String(value || '').toLowerCase()
}

// --- Hono 应用工厂 ---
export function createApp(engine, options = {}) {
  const appPort = options.port || PORT
  const appHost = options.host || HOST
  const configStore = options.configStore || defaultConfigStore
  const nodeLogger =
    options.nodeLogger || createNodeLogger(configStore.configDir || CONFIG_DIR)
  const wssRef = options.wssRef || { current: null }
  const serverInstanceRef = options.serverInstanceRef || { current: null }
  const trustPrivateNetwork =
    options.trustPrivateNetwork ?? isPublicListenHost(appHost)
  const allowedOrigins = getAllowedOrigins(
    appPort,
    options.allowedOrigins ?? process.env.MOSTBOX_ALLOWED_ORIGINS
  )
  const downloadTasks = createDownloadTaskRegistry(engine)
  // With a password set no address is trusted, not even this computer's: a
  // reverse proxy here can make any visitor look local.
  const adminPassword = createAdminPassword(
    options.adminPassword ?? process.env.MOSTBOX_ADMIN_PASSWORD
  )

  /** An invite for the administrator to use and to hand out. */
  function ensureInvite() {
    const [existing] = getRemoteInviteSet()
    if (existing || options.remoteInvites !== undefined) return existing || ''
    const invite = randomBytes(16).toString('hex')
    const result = configStore.saveNodeConfigPatch({ remoteInvites: [invite] })
    return result.success ? invite : ''
  }

  function getRemoteInviteSet() {
    const invites =
      options.remoteInvites === undefined
        ? configStore.getNodeConfig().remoteInvites
        : normalizeRemoteInvites(options.remoteInvites)
    return new Set(invites)
  }

  function isValidInvite(c) {
    const invite = String(c.req.header('x-mostbox-invite') || '').trim()
    return hasValidInvite(getRemoteInviteSet(), invite)
  }

  function isRemoteRequest(c) {
    return c.get('requestAccessMode') === 'remote'
  }

  function hasAllowedOrigin(c) {
    return isAllowedRequestOrigin(
      c.req.header('origin'),
      allowedOrigins,
      c.req.header('host')
    )
  }

  function getRequestAccessMode(c) {
    if (adminPassword) {
      return hasAllowedOrigin(c) &&
        adminPassword.verify(c.req.header('x-mostbox-admin'))
        ? 'admin'
        : 'remote'
    }
    const remote = isRemoteAccessRequest({
      origin: c.req.header('origin'),
      host: c.req.header('host'),
      local: isLocalRequest(c, { trustPrivateNetwork }),
      allowedOrigins,
    })
    if (remote) return 'remote'
    return isLocalRequest(c) ? 'loopback' : 'lan'
  }

  function isAdminMode(accessMode) {
    return accessMode === (adminPassword ? 'admin' : 'loopback')
  }

  function authMiddleware() {
    return async (c, next) => {
      const path = getRequestPath(c)
      const accessMode = getRequestAccessMode(c)
      c.set('requestAccessMode', accessMode)

      const signingInAsAdmin =
        Boolean(adminPassword) &&
        hasAllowedOrigin(c) &&
        ((isAdminAccessApi(path) && c.req.method === 'GET') ||
          (isAdminLoginApi(path) && c.req.method === 'POST'))
      if (accessMode === 'remote' && !signingInAsAdmin) {
        if (!isValidInvite(c)) return getInvalidInviteResponse(c)
      }

      const authHeader = c.req.header('authorization')
      if (authHeader) {
        if (isPublicFileDownloadPath(path)) {
          await next()
          return
        }

        const auth = verifyAuthHeader(authHeader, c.req.method, path)
        if (!auth.ok) {
          return c.json({ error: auth.error, code: 'UNAUTHORIZED' }, 401)
        }
        c.set('userAddress', auth.address)
      }

      if (
        accessMode === 'remote' &&
        path === '/api/node/policy' &&
        c.req.method === 'GET'
      ) {
        if (!c.get('userAddress')) {
          return c.json(
            { error: 'Login required', code: 'LOGIN_REQUIRED' },
            401
          )
        }
        await next()
        return
      }

      if (isAdminApi(path)) {
        if (
          signingInAsAdmin ||
          (isAdminAccessApi(path) && c.req.method === 'GET')
        ) {
          await next()
          return
        }

        // Node administration is for the person at this computer only, or for
        // whoever has the administration password when one is set.
        if (adminPassword && !isAdminMode(accessMode)) {
          return c.json(
            {
              error: 'Administration password required',
              code: 'ADMIN_LOGIN_REQUIRED',
            },
            401
          )
        }
        if (!isAdminMode(accessMode)) {
          return c.json(
            {
              error: 'Node administration is limited to loopback requests',
              code: 'ADMIN_LOOPBACK_REQUIRED',
            },
            403
          )
        }
      }

      // Not counted: a missing login costs nothing to reject and guesses
      // nothing; signed-out pages that poll must not lock out their IP.
      if (requiresUserAuth(path) && !c.get('userAddress')) {
        return c.json({ error: 'Login required', code: 'LOGIN_REQUIRED' }, 401)
      }

      await next()
    }
  }

  // WebSocket 广播
  const channelSubscriptions = new Map()

  function mayReceive(client, event, owner) {
    if (client.isAdmin) return true
    if (ADMIN_EVENTS.has(event)) return false
    if (OWNER_EVENT_PREFIXES.some(prefix => event.startsWith(prefix))) {
      return Boolean(owner) && normalizeAddress(client.userAddress) === owner
    }
    return true
  }

  function wsBroadcast(event, data) {
    const fullPayload = JSON.stringify({ event, data })
    const publicPayload =
      event === 'node:status'
        ? JSON.stringify({ event, data: withoutHoldings(data) })
        : fullPayload
    const owner = normalizeAddress(
      data?.ownerAddress || engine.getDownloadOwner?.(data?.taskId)
    )
    const wss = wssRef.current
    if (wss) {
      wss.clients.forEach(client => {
        if (client.readyState === 1 && mayReceive(client, event, owner)) {
          const payload = client.isAdmin ? fullPayload : publicPayload
          try {
            client.send(payload)
          } catch (err) {
            console.warn('[WS] Failed to send to client:', err.message)
          }
        }
      })
    }
  }

  async function broadcastNodeStatus() {
    try {
      const status = await buildNodeStatus(
        engine,
        configStore,
        appPort,
        appHost
      )
      wsBroadcast('node:status', status)
      return status
    } catch (err) {
      const entry = nodeLogger.append({
        level: 'error',
        event: 'node:status:error',
        message: err.message,
      })
      wsBroadcast('node:log', entry)
      return null
    }
  }

  function appendNodeLog(input) {
    const entry = nodeLogger.append(input)
    wsBroadcast('node:log', entry)
    return entry
  }

  function wsSendToChannel(channelName, event, data, target) {
    const payload = JSON.stringify({ event, data })
    const subscribers = channelSubscriptions.get(channelName)
    if (subscribers) {
      subscribers.forEach(ws => {
        if (target !== undefined && ws.presenceSourceId !== target) return
        if (event === 'channel:voice') {
          try {
            if (
              !ws.userAddress ||
              engine.resolveChannelKey(channelName, {
                ownerAddress: ws.userAddress,
              }) !== channelName
            )
              return
          } catch {
            return
          }
        }
        if (ws.readyState === 1) {
          try {
            ws.send(payload)
          } catch (err) {
            console.warn(
              '[WS] Failed to send to channel subscriber:',
              err.message
            )
          }
        }
      })
    }
  }

  function subscribeToChannel(ws, channelName) {
    if (!channelSubscriptions.has(channelName)) {
      channelSubscriptions.set(channelName, new Set())
    }
    channelSubscriptions.get(channelName).add(ws)
  }

  function unsubscribeFromChannel(ws, channelName) {
    const subscribers = channelSubscriptions.get(channelName)
    if (subscribers) {
      subscribers.delete(ws)
      if (subscribers.size === 0) {
        channelSubscriptions.delete(channelName)
      }
    }
  }

  function cleanupWsSubscriptions(ws) {
    for (const [channel, subscribers] of channelSubscriptions) {
      subscribers.delete(ws)
      if (subscribers.size === 0) {
        channelSubscriptions.delete(channel)
      }
    }
  }

  function validateWebSocketRequest(req) {
    const url = new URL(req.url, `http://localhost:${appPort}`)
    const invite = String(url.searchParams.get('invite') || '').trim()
    if (
      !isAllowedRequestOrigin(
        req.headers.origin,
        allowedOrigins,
        req.headers.host
      )
    ) {
      return false
    }
    if (isWebSocketAdmin(req)) return true
    const remote =
      Boolean(adminPassword) ||
      isRemoteAccessRequest({
        origin: req.headers.origin,
        host: req.headers.host,
        local: isLocalUpgradeRequest(req, { trustPrivateNetwork }),
        allowedOrigins,
      })
    if (!remote) return true

    const wsInviteSet = new Set(configStore.getNodeConfig().remoteInvites)
    if (!hasValidInvite(wsInviteSet, invite)) {
      return false
    }

    return Boolean(getWebSocketUserAddress(req))
  }

  /** Whether a socket may see the whole node; same rule as for requests. */
  function isWebSocketAdmin(req) {
    if (
      !isAllowedRequestOrigin(
        req.headers.origin,
        allowedOrigins,
        req.headers.host
      )
    ) {
      return false
    }
    if (!adminPassword) return isLocalUpgradeRequest(req)
    const url = new URL(req.url, `http://localhost:${appPort}`)
    return adminPassword.verify(url.searchParams.get('admin'))
  }

  function getWebSocketUserAddress(req) {
    const url = new URL(req.url, `http://localhost:${appPort}`)
    const cert = url.searchParams.get('cert') || ''
    const timestamp = url.searchParams.get('timestamp') || ''
    const signature = url.searchParams.get('signature') || ''
    const auth = verifyAuthHeader(
      `${cert},${timestamp},${signature}`,
      'GET',
      '/ws'
    )
    return auth.ok ? auth.address : ''
  }

  // 将广播函数挂载到 engine 上供外部测试使用
  engine.wsBroadcast = wsBroadcast
  engine.wsSendToChannel = wsSendToChannel

  const app = new Hono()
  app.use('/api/*', async (c, next) => {
    if (c.req.header('access-control-request-private-network') === 'true') {
      c.header('Access-Control-Allow-Private-Network', 'true')
    }
    await next()
  })

  // CORS 中间件
  app.use(
    '/api/*',
    cors({
      origin: (origin, c) =>
        isAllowedRequestOrigin(origin, allowedOrigins, c.req.header('host'))
          ? origin
          : null,
      credentials: true,
    })
  )

  app.use('/api/*', authMiddleware())

  // 全局错误处理
  app.onError((err, c) => {
    console.error('[API Error]', err)
    try {
      const errorLogDir = configStore.configDir || CONFIG_DIR
      const errorLogPath = path.join(errorLogDir, 'server-error.log')
      if (!fs.existsSync(errorLogDir)) {
        fs.mkdirSync(errorLogDir, { recursive: true })
      }
      fs.appendFileSync(
        errorLogPath,
        `[${new Date().toISOString()}] ${err.stack}\n`
      )
    } catch {}
    return c.json({ error: err.message, code: err.code }, 500)
  })

  // --- API 路由注册 ---
  registerNodeRoutes(app, {
    engine,
    appPort,
    appHost,
    configStore,
    nodeLogger,
    getDataPath,
    getRemoteInviteSet,
    isRemoteRequest,
    isAdminMode,
    adminPassword,
    ensureInvite,
    appendNodeLog,
    broadcastNodeStatus,
    wsBroadcast,
    serverInstanceRef,
  })
  registerSeedRoutes(app, { engine, appendNodeLog, broadcastNodeStatus })
  registerGomokuRoutes(app, { engine })
  registerSendRoutes(app, { engine })
  registerFileRoutes(app, {
    engine,
    configStore,
    wsBroadcast,
    downloadTasks,
    appendNodeLog,
  })
  registerChannelRoutes(app, { engine })
  registerStaticRoutes(app)

  if (adminPassword) ensureInvite()

  return {
    app,
    wsBroadcast,
    wsSendToChannel,
    broadcastNodeStatus,
    appendNodeLog,
    subscribeToChannel,
    unsubscribeFromChannel,
    cleanupWsSubscriptions,
    validateWebSocketRequest,
    getWebSocketUserAddress,
    isWebSocketAdmin,
    downloadTasks,
  }
}
