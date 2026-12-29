import { it } from 'node:test'
import assert from 'node:assert'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { MostBoxEngine } from '../../src/index.js'

const CLI = fileURLToPath(new URL('../../cli.js', import.meta.url))
// Loopback addresses of its own, so a node running on this computer is not in
// the way. macOS has only 127.0.0.1.
const HOST = process.platform === 'darwin' ? '127.0.0.1' : '127.0.0.77'

function createHome() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'most-second-start-'))
  const dataPath = path.join(home, 'data')
  fs.mkdirSync(path.join(home, '.most-box'))
  fs.writeFileSync(
    path.join(home, '.most-box', 'config.json'),
    JSON.stringify({ dataPath, node: { bootstrap: ['127.0.0.1:1'] } })
  )
  return { home, dataPath }
}

async function start(home) {
  const child = spawn(process.execPath, [CLI, '--host', HOST], {
    env: { ...process.env, HOME: home, USERPROFILE: home },
    stdio: ['ignore', 'ignore', 'pipe'],
  })
  let stderr = ''
  child.stderr.on('data', chunk => (stderr += chunk))
  const [code] = await once(child, 'close')
  return { code, stderr }
}

it('says that MostBox may already run when its port is in use', async t => {
  const { home } = createHome()
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const server = net.createServer()
  server.listen(1976, HOST)
  await once(server, 'listening')
  t.after(() => server.close())

  const { code, stderr } = await start(home)
  assert.strictEqual(code, 1)
  assert.match(stderr, /Port 1976 is in use\. MostBox may already be running/)
  assert.doesNotMatch(stderr, /\n\s+at /)
})

it('says so when another program uses the data folder', async t => {
  const { home, dataPath } = createHome()
  const engine = new MostBoxEngine({ dataPath, bootstrap: ['127.0.0.1:1'] })
  await engine.start()
  t.after(async () => {
    await engine.stop()
    fs.rmSync(home, { recursive: true, force: true })
  })

  const { code, stderr } = await start(home)
  assert.strictEqual(code, 1)
  assert.match(stderr, /another program is using the data folder/)
  assert.doesNotMatch(stderr, /\n\s+at /)
})
