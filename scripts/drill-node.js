// One MostBox node (engine + the daemon's HTTP app) for scripts/node-exit-drill-real.js.
// Listens on 127.0.0.1 by default, reached through an SSH tunnel; with
// --listen <address> it listens there and requires --invite (x-mostbox-invite),
// like a remote node. Serves the daemon's WebSocket too, so the mobile app's
// remote mode can connect to it. Prints one JSON line {"ready":true,...} once HTTP answers, and stops
// when stdin closes (the SSH session ends) or on SIGTERM/SIGINT.
//
//   node scripts/drill-node.js --port 19801 --data /tmp/drill/a \
//     [--bootstrap host:port[,host:port]] [--listen 192.0.2.10 --invite <code>]
import fs from 'node:fs'
import path from 'node:path'
import { serve } from '@hono/node-server'
import { createApp, createWebSocketServer } from '../server/index.js'
import { MostBoxEngine } from '../server/src/index.js'
import { createNodeConfigStore } from '../server/src/node/config.js'
import { createNodeLogger } from '../server/src/node/logs.js'

const options = {}
const argv = process.argv.slice(2)
for (let i = 0; i < argv.length; i += 2) options[argv[i].slice(2)] = argv[i + 1]
if (!options.port || !options.data) throw new Error('Missing --port or --data')

const port = Number(options.port)
const dataPath = path.resolve(options.data)
fs.mkdirSync(dataPath, { recursive: true })
const engine = new MostBoxEngine({
  dataPath: path.join(dataPath, 'storage'),
  bootstrap: options.bootstrap ? options.bootstrap.split(',') : null,
})
await engine.start()
const configStore = createNodeConfigStore(path.join(dataPath, 'config'))
// The WebSocket checks the invite against the config file, HTTP against the
// option; set both.
if (options.invite) {
  configStore.saveNodeConfigPatch({ remoteInvites: [options.invite] })
}
const nodeLogger = createNodeLogger(configStore.configDir)
const wssRef = { current: null }
const runtime = createApp(engine, {
  port,
  configStore,
  nodeLogger,
  wssRef,
  ...(options.invite ? { remoteInvites: [options.invite] } : {}),
})
const server = serve({
  fetch: runtime.app.fetch,
  port,
  hostname: options.listen || '127.0.0.1',
})
wssRef.current = createWebSocketServer({
  engine,
  serverInstance: server,
  validateWebSocketRequest: runtime.validateWebSocketRequest,
  getWebSocketUserAddress: runtime.getWebSocketUserAddress,
  isWebSocketAdmin: runtime.isWebSocketAdmin,
  subscribeToChannel: runtime.subscribeToChannel,
  unsubscribeFromChannel: runtime.unsubscribeFromChannel,
  cleanupWsSubscriptions: runtime.cleanupWsSubscriptions,
})

let stopping = false
async function stop() {
  if (stopping) return
  stopping = true
  wssRef.current?.close()
  server.close()
  await engine.stop().catch(() => {})
  process.exit(0)
}
process.on('SIGTERM', stop)
process.on('SIGINT', stop)
process.stdin.on('end', stop)
process.stdin.on('close', stop)
process.stdin.resume()

// The swarm comes up after start() on slow DHT joins; report ready only once
// the node answers with its id.
for (;;) {
  try {
    const res = await fetch(
      `http://${options.listen || '127.0.0.1'}:${port}/api/node-id`,
      {
        headers: options.invite ? { 'x-mostbox-invite': options.invite } : {},
      }
    )
    if (res.ok) break
  } catch {}
  await new Promise(resolve => setTimeout(resolve, 250))
}
console.log(JSON.stringify({ ready: true, port, dataPath, pid: process.pid }))
