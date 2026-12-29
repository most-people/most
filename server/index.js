import { once } from 'node:events'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { WebSocketServer } from 'ws'
import { serve } from '@hono/node-server'
import { MostBoxEngine } from './src/index.js'
import {
  DEFAULT_NODE_HOST,
  DEFAULT_NODE_PORT,
  createNodeConfigStore,
} from './src/node/config.js'
import { createNodeLogger } from './src/node/logs.js'
import { UPLOAD_TMP_DIR, createApp, getDataPath } from './src/http/app.js'

export { createApp } from './src/http/app.js'

const SEED_METRICS_LOG_INTERVAL_MS = 60_000

export function parseRuntimeArgs(argv = process.argv.slice(2)) {
  const options = {}

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--host') {
      options.host = String(argv[index + 1] || '').trim()
      index += 1
    } else if (arg.startsWith('--host=')) {
      options.host = arg.slice('--host='.length).trim()
    }
  }

  return options
}

function getRuntimeHost(nodeConfig, runtimeArgs) {
  return runtimeArgs.host || nodeConfig.host || DEFAULT_NODE_HOST
}

function getDisplayHost(host) {
  if (host === '0.0.0.0') return 'localhost'
  if (host === '::') return '[::1]'
  return host
}

function cleanUploadTempDir() {
  if (!fs.existsSync(UPLOAD_TMP_DIR)) return

  const staleFiles = fs.readdirSync(UPLOAD_TMP_DIR)
  for (const file of staleFiles) {
    try {
      fs.unlinkSync(path.join(UPLOAD_TMP_DIR, file))
    } catch (err) {
      console.warn('[MostBox] Failed to clean upload temp file:', err.message)
    }
  }
  console.log(`[MostBox] Cleaned ${staleFiles.length} stale upload temp files`)
}

export function bindEngineEvents({
  engine,
  wsBroadcast,
  wsSendToChannel,
  appendNodeLog,
  broadcastNodeStatus,
}) {
  let engineReadyForStatus = false
  const loggedSeedStates = new Map()
  const lastSeedMetricsLogAt = new Map()
  const safeBroadcastNodeStatus = () => {
    if (engineReadyForStatus) {
      broadcastNodeStatus()
    }
  }

  const getSeedStateLogEvent = status => {
    if (status === 'queued') return 'node:seed:queued'
    if (status === 'joining') return 'node:topic:joining'
    if (status === 'active') return 'node:seed:active'
    if (status === 'paused') return 'node:seed:paused'
    if (status === 'error') return 'node:seed:error'
    return 'node:seed:state'
  }

  engine.on('download:progress', data => wsBroadcast('download:progress', data))
  engine.on('download:status', data => {
    wsBroadcast('download:status', data)
    if (data?.status === 'verifying') {
      appendNodeLog({
        event: 'node:download:verifying',
        message: 'Download CID verification started',
        data: {
          taskId: data.taskId,
          cid: data.cid,
          topic: data.topic,
          status: data.status,
        },
      })
    }
  })
  engine.on('download:success', data => {
    wsBroadcast('download:success', data)
    appendNodeLog({
      event: 'node:download:success',
      message: 'Download verified and stored',
      data,
    })
    safeBroadcastNodeStatus()
  })
  engine.on('download:cancelled', data =>
    wsBroadcast('download:cancelled', data)
  )
  engine.on('publish:progress', data => {
    wsBroadcast('publish:progress', data)
    appendNodeLog({
      event: 'node:publish:progress',
      message: `Publish progress: ${data.stage || 'unknown'}`,
      data: {
        stage: data.stage,
        cid: data.cid,
        file: data.file,
        size: data.size,
      },
    })
  })
  engine.on('publish:success', data => {
    wsBroadcast('publish:success', data)
    appendNodeLog({
      event: 'node:publish:success',
      message: 'File published and seeding',
      data: { cid: data.cid, fileName: data.fileName },
    })
    safeBroadcastNodeStatus()
  })
  engine.on('connection', () => {
    // Account sync joins its topic during start(), so peers can connect
    // before the engine is initialized, when getNetworkStatus() throws.
    if (!engineReadyForStatus) return
    wsBroadcast('network:status', engine.getNetworkStatus())
    safeBroadcastNodeStatus()
  })
  engine.on('holding:updated', data => {
    appendNodeLog({
      event: 'node:holding:updated',
      message: 'Holding metadata updated',
      data: { cid: data.cid, size: data.size },
    })
    safeBroadcastNodeStatus()
  })
  engine.on('holding:removed', data => {
    appendNodeLog({
      event: 'node:holding:removed',
      message: 'Holding metadata removed',
      data,
    })
    safeBroadcastNodeStatus()
  })
  engine.on('file:topic:joined', data => {
    appendNodeLog({
      event: 'node:topic:joined',
      message: 'CID topic joined',
      data,
    })
    safeBroadcastNodeStatus()
  })
  engine.on('holding:resume', data => {
    appendNodeLog({
      level: data.status === 'error' ? 'error' : 'info',
      event: `node:holding:resume:${data.status || 'state'}`,
      message:
        data.status === 'active'
          ? 'Holding resumed and joined CID topic'
          : data.status === 'error'
            ? 'Holding resume failed'
            : 'Holding resume check started',
      data: {
        cid: data.cid,
        topic: data.topic,
        driveName: data.driveName,
        status: data.status,
        error: data.error,
        code: data.code,
      },
    })
    safeBroadcastNodeStatus()
  })
  engine.on('seed:state', data => {
    const status = data?.status || 'unknown'
    const cid = data?.cid || ''
    const signature = [
      status,
      data?.topic || '',
      data?.driveName || '',
      data?.error || '',
    ].join('|')
    if (loggedSeedStates.get(cid) === signature) return
    loggedSeedStates.set(cid, signature)
    appendNodeLog({
      level: status === 'error' ? 'error' : 'info',
      event: getSeedStateLogEvent(status),
      message:
        status === 'error'
          ? 'CID seed state changed to error'
          : `CID seed state changed to ${status}`,
      data: {
        cid,
        topic: data?.topic,
        driveName: data?.driveName,
        status,
        error: data?.error,
      },
    })
    safeBroadcastNodeStatus()
  })
  engine.on('seed:state:removed', data => {
    const cid = data?.cid
    if (!cid) return
    loggedSeedStates.delete(cid)
    lastSeedMetricsLogAt.delete(cid)
  })
  engine.on('seed:metrics', data => {
    wsBroadcast('seed:metrics', data)
    const cid = data?.cid
    const now = Date.now()
    const lastLoggedAt = lastSeedMetricsLogAt.get(cid) || 0
    if (cid && now - lastLoggedAt >= SEED_METRICS_LOG_INTERVAL_MS) {
      lastSeedMetricsLogAt.set(cid, now)
      appendNodeLog({
        event: 'node:seed:metrics',
        message: 'Seed metrics updated',
        data: {
          cid,
          peerCount: data.peerCount,
          lastServedAt: data.lastServedAt,
          totalServedBytes: data.totalServedBytes,
        },
      })
    }
    safeBroadcastNodeStatus()
  })
  engine.on('channel:message', data =>
    wsSendToChannel(data.channel, 'channel:message', data)
  )
  engine.on('channel:peer:online', data =>
    wsBroadcast('channel:peer:online', data)
  )
  engine.on('channel:peer:offline', data =>
    wsBroadcast('channel:peer:offline', data)
  )
  engine.on('channel:sync:available', data =>
    wsBroadcast('channel:sync:available', data)
  )
  engine.on('channel:presence', data =>
    wsSendToChannel(data.channelKey, 'channel:presence', data)
  )
  engine.on('channel:member-profile', data =>
    wsSendToChannel(data.channelKey, 'channel:member-profile', data)
  )
  engine.on('channel:voice', (data, target) =>
    wsSendToChannel(data.channelKey, 'channel:voice', data, target)
  )
  engine.on('channel:joined', data => wsBroadcast('channel:joined', data))
  engine.on('channel:left', data => wsBroadcast('channel:left', data))
  engine.on('user:metadata:updated', data => {
    appendNodeLog({
      event: 'node:user-metadata:updated',
      message: 'User metadata updated',
      data,
    })
    wsBroadcast('user:metadata:updated', data)
    safeBroadcastNodeStatus()
  })

  return {
    markReady() {
      engineReadyForStatus = true
    },
  }
}

export function createWebSocketServer({
  engine,
  serverInstance,
  validateWebSocketRequest,
  getWebSocketUserAddress,
  isWebSocketAdmin,
  subscribeToChannel,
  unsubscribeFromChannel,
  cleanupWsSubscriptions,
}) {
  const wss = new WebSocketServer({ noServer: true })
  let wsConnectionCounter = 0

  wss.on('connection', (ws, req) => {
    ws.userAddress = getWebSocketUserAddress(req)
    ws.isAdmin = isWebSocketAdmin?.(req) === true
    ws.presenceSourceId = `ws:${++wsConnectionCounter}`
    ws.on('error', () => {})
    ws.on('close', () => {
      cleanupWsSubscriptions(ws)
      try {
        engine.clearChannelPresenceSource(ws.presenceSourceId)
      } catch {}
    })
    ws.on('message', raw => {
      try {
        const msg = JSON.parse(raw)
        const { event, data = {} } = msg

        switch (event) {
          case 'register':
            ws.peerId = data.peerId
            break
          case 'channel:subscribe':
            if (data.channel && ws.userAddress) {
              try {
                const channel = String(data.channel).trim().toLowerCase()
                // Engine events are addressed by the public channel ID.
                const channelKey = engine.resolveChannelKey(channel, {
                  ownerAddress: ws.userAddress,
                })
                subscribeToChannel(ws, channelKey)
                ws.send(
                  JSON.stringify({
                    event: 'channel:subscribed',
                    data: { channel, channelKey },
                  })
                )
              } catch {}
            }
            break
          case 'channel:unsubscribe':
            if (data.channel && ws.userAddress) {
              try {
                unsubscribeFromChannel(
                  ws,
                  engine.resolveChannelKey(String(data.channel).trim(), {
                    ownerAddress: ws.userAddress,
                  })
                )
              } catch {}
            }
            break
          case 'channel:presence:join':
            if (data.channel && ws.userAddress) {
              engine.joinChannelPresence(data.channel, {
                ownerAddress: ws.userAddress,
                sourceId: ws.presenceSourceId,
                signed: data.signed,
              })
            }
            break
          case 'channel:presence:heartbeat':
            if (data.channel && ws.userAddress) {
              engine.heartbeatChannelPresence(data.channel, {
                ownerAddress: ws.userAddress,
                sourceId: ws.presenceSourceId,
                signed: data.signed,
              })
            }
            break
          case 'channel:presence:profile':
            if (data.channel && ws.userAddress) {
              engine.updateChannelPresenceProfile(data.channel, {
                ownerAddress: ws.userAddress,
                sourceId: ws.presenceSourceId,
                signed: data.signed,
              })
            }
            break
          case 'channel:presence:leave':
            if (data.channel && ws.userAddress) {
              engine.leaveChannelPresence(data.channel, {
                ownerAddress: ws.userAddress,
                sourceId: ws.presenceSourceId,
                signed: data.signed,
              })
            }
            break
          case 'channel:voice:join':
          case 'channel:voice:state':
          case 'channel:voice:heartbeat':
          case 'channel:voice:leave':
          case 'channel:voice:signal':
            if (data.channel && ws.userAddress) {
              engine.sendChannelVoiceEvent(data.channel, data.signed, {
                ownerAddress: ws.userAddress,
                sourceId: ws.presenceSourceId,
                event: event.slice('channel:voice:'.length),
              })
            }
            break
        }
      } catch (err) {
        console.error('[WS Message Error]', err.message)
      }
    })
  })

  serverInstance.on('upgrade', (req, socket, head) => {
    if (!req.url.startsWith('/ws')) {
      socket.destroy()
      return
    }

    if (!validateWebSocketRequest(req)) {
      socket.destroy()
      return
    }

    wss.handleUpgrade(req, socket, head, ws => {
      wss.emit('connection', ws, req)
    })
  })

  return wss
}

function bindShutdownSignals({ engine, wssRef, serverInstanceRef }) {
  async function shutdown(message) {
    if (message) console.log(message)
    await engine.stop()
    if (wssRef.current) wssRef.current.close()
    serverInstanceRef.current.close()
    process.exit(0)
  }

  process.on('SIGINT', () => {
    shutdown('\n[MostBox] Shutting down...')
  })

  process.on('SIGTERM', () => {
    shutdown()
  })
}

// --- 主函数 ---
export async function main() {
  console.log('[MostBox] Starting core daemon...')

  const configStore = createNodeConfigStore()
  const nodeLogger = createNodeLogger(configStore.configDir)
  const dataPath = getDataPath(configStore)
  console.log(`[MostBox] Storage: ${dataPath}`)

  const nodeConfig = configStore.getNodeConfig()
  const runtimeArgs = parseRuntimeArgs()
  const port = DEFAULT_NODE_PORT
  const host = getRuntimeHost(nodeConfig, runtimeArgs)
  const engine = new MostBoxEngine({
    dataPath,
    maxFileSize: nodeConfig.maxFileSizeBytes,
    capacityBytes: nodeConfig.capacityBytes,
    relayThrough: nodeConfig.relayPublicKey
      ? Buffer.from(nodeConfig.relayPublicKey, 'hex')
      : null,
    bootstrap: nodeConfig.bootstrap.length > 0 ? nodeConfig.bootstrap : null,
  })

  const wssRef = { current: null }
  const serverInstanceRef = { current: null }

  const appRuntime = createApp(engine, {
    port,
    host,
    configStore,
    nodeLogger,
    wssRef,
    serverInstanceRef,
  })

  const engineEvents = bindEngineEvents({
    engine,
    wsBroadcast: appRuntime.wsBroadcast,
    wsSendToChannel: appRuntime.wsSendToChannel,
    appendNodeLog: appRuntime.appendNodeLog,
    broadcastNodeStatus: appRuntime.broadcastNodeStatus,
  })

  await engine.start()
  // Only now is it sure that no other running node is using these files.
  cleanUploadTempDir()
  engineEvents.markReady()
  console.log('[MostBox] Engine ready')
  appRuntime.appendNodeLog({
    event: 'node:ready',
    message: 'Node daemon ready',
    data: { dataPath, host, port },
  })
  appRuntime.broadcastNodeStatus()

  serverInstanceRef.current = serve(
    { fetch: appRuntime.app.fetch, port, hostname: host },
    () => {
      const displayUrl = `http://${getDisplayHost(host)}:${port}`
      console.log(`[MostBox] Server running at ${displayUrl}`)
      if (host !== DEFAULT_NODE_HOST) {
        console.log(`[MostBox] Listening on ${host}:${port}`)
      }
    }
  )

  wssRef.current = createWebSocketServer({
    engine,
    serverInstance: serverInstanceRef.current,
    validateWebSocketRequest: appRuntime.validateWebSocketRequest,
    getWebSocketUserAddress: appRuntime.getWebSocketUserAddress,
    isWebSocketAdmin: appRuntime.isWebSocketAdmin,
    subscribeToChannel: appRuntime.subscribeToChannel,
    unsubscribeFromChannel: appRuntime.unsubscribeFromChannel,
    cleanupWsSubscriptions: appRuntime.cleanupWsSubscriptions,
  })

  try {
    await once(serverInstanceRef.current, 'listening')
  } catch (err) {
    await engine.stop()
    if (err.code !== 'EADDRINUSE') throw err
    throw new Error(
      `端口 ${port} 已被占用。MostBox 可能已经在运行，可直接打开 http://${getDisplayHost(host)}:${port}；否则请关闭占用该端口的程序后重试。\n` +
        `Port ${port} is in use. MostBox may already be running: open http://${getDisplayHost(host)}:${port}. Otherwise close the program that uses the port and try again.`,
      { cause: 'ALREADY_RUNNING' }
    )
  }

  bindShutdownSignals({ engine, wssRef, serverInstanceRef })

  return engine
}

/** Runs the daemon for the command line; a second start gets a plain message. */
export function runFromCommandLine() {
  main().catch(err => {
    if (err.cause === 'ALREADY_RUNNING') {
      console.error(`[MostBox] ${err.message}`)
    } else {
      console.error('[MostBox] Fatal error:', err)
    }
    process.exit(1)
  })
}

// 仅在直接运行时执行 main（通过 node server/index.js 或 CLI）
const isMain =
  process.argv[1] &&
  (import.meta.url === new URL(process.argv[1], 'file://').href ||
    fileURLToPath(import.meta.url) === path.resolve(process.argv[1]))
if (isMain) runFromCommandLine()
