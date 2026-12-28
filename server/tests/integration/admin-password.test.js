import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { serve } from '@hono/node-server'
import { WebSocket } from 'ws'
import {
  bindEngineEvents,
  createApp,
  createWebSocketServer,
} from '../../index.js'
import { MostBoxEngine } from '../../src/index.js'
import { createNodeConfigStore } from '../../src/node/config.js'
import { createNodeLogger } from '../../src/node/logs.js'
import { buildAuthHeaders } from '../../src/utils/auth.js'
import { createLoginSession } from '../../src/utils/userIdentity.js'

const PASSWORD = 'nas-owner-password'
const INVITE = 'family-invite'
const PORT = 19791

// Who asks: socket address and Host header.
const CLIENTS = {
  loopback: ['127.0.0.1', 'localhost:1976'],
  'proxy that rewrites Host': ['127.0.0.1', '127.0.0.1:1976'],
  'proxy that keeps Host': ['127.0.0.1', 'nas.example.com'],
  lan: ['192.168.31.20', '192.168.31.52:1976'],
  'lan by name': ['192.168.31.20', 'umbrel.local:1976'],
  internet: ['203.0.113.9', '203.0.113.1:1976'],
}

describe('node with an administration password', { timeout: 60000 }, () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'most-admin-password-'))
  const configStore = createNodeConfigStore(path.join(tmpDir, 'config'))
  const nodeLogger = createNodeLogger(path.join(tmpDir, 'config'))
  let engine
  let alice
  let bob

  before(async () => {
    globalThis.localStorage ??= {
      getItem: () => null,
      setItem() {},
      removeItem() {},
    }
    engine = new MostBoxEngine({
      dataPath: path.join(tmpDir, 'data'),
      bootstrap: [],
    })
    await engine.start()
    ;[alice, bob] = await Promise.all(
      ['alice', 'bob'].map(async name => {
        const session = await createLoginSession(name, 'test-pass-1')
        return session.identity || session
      })
    )
  })

  after(async () => {
    await engine.stop()
    fs.rmSync(tmpDir, { recursive: true, force: true })
  })

  function createNode(options = {}) {
    configStore.saveNodeConfigPatch({ remoteInvites: [INVITE] })
    const runtime = createApp(engine, {
      host: '0.0.0.0',
      configStore,
      nodeLogger,
      adminPassword: PASSWORD,
      ...options,
    })
    const call = async (
      url,
      {
        from = 'lan',
        method = 'GET',
        invite,
        token,
        body,
        identity,
        origin,
      } = {}
    ) => {
      const [remoteAddress, host] = CLIENTS[from]
      const response = await runtime.app.request(
        url,
        {
          method,
          headers: {
            host,
            ...(origin ? { origin } : {}),
            ...(invite ? { 'x-mostbox-invite': invite } : {}),
            ...(token ? { 'x-mostbox-admin': token } : {}),
            ...(body ? { 'content-type': 'application/json' } : {}),
            ...(identity ? await buildAuthHeaders(identity, method, url) : {}),
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        },
        { incoming: { socket: { remoteAddress } } }
      )
      const text = await response.text()
      return { status: response.status, data: text ? JSON.parse(text) : null }
    }
    const login = (password = PASSWORD, options = {}) =>
      call('/api/admin/login', {
        method: 'POST',
        body: { password },
        ...options,
      })
    return { runtime, call, login }
  }

  it('trusts no address without a credential', async () => {
    const { call } = createNode()
    for (const from of Object.keys(CLIENTS)) {
      for (const url of [
        '/api/node-id',
        '/api/node/status',
        '/api/node/config',
        '/api/remote/capabilities',
        '/api/files',
        '/api/openapi.json',
      ]) {
        const { status, data } = await call(url, { from })
        assert.equal(status, 403, `${from} ${url}`)
        assert.equal(data.code, 'INVALID_INVITE')
      }
      const access = await call('/api/admin/access', { from })
      assert.deepEqual(access.data, {
        mode: 'remote',
        authorized: false,
        passwordRequired: true,
      })
    }
  })

  it('lets an invite use the node but not administer it', async () => {
    const { call } = createNode()
    for (const from of Object.keys(CLIENTS)) {
      const options = { from, invite: INVITE }
      assert.equal((await call('/api/node-id', options)).status, 200)
      const capabilities = await call('/api/remote/capabilities', options)
      assert.equal(capabilities.data.adminAvailable, false)
      for (const [method, url] of [
        ['GET', '/api/node/config'],
        ['POST', '/api/node/config'],
        ['GET', '/api/node/logs'],
        ['GET', '/api/admin/users'],
        ['POST', '/api/shutdown'],
      ]) {
        const { status, data } = await call(url, {
          ...options,
          method,
          ...(method === 'POST' ? { body: {} } : {}),
        })
        assert.equal(status, 401, `${from} ${url}`)
        assert.equal(data.code, 'ADMIN_LOGIN_REQUIRED')
      }
    }
  })

  it('administers from any address after signing in', async () => {
    const { call, login } = createNode()
    for (const from of Object.keys(CLIENTS)) {
      const session = await login(PASSWORD, { from })
      assert.equal(session.status, 200)
      assert.equal(session.data.invite, INVITE)
      const options = { from, token: session.data.token }
      assert.deepEqual((await call('/api/admin/access', options)).data, {
        mode: 'admin',
        authorized: true,
        passwordRequired: true,
      })
      const config = await call('/api/node/config', options)
      assert.equal(config.status, 200)
      assert.deepEqual(config.data.remoteInvites, [INVITE])

      await call('/api/admin/login', { ...options, method: 'DELETE' })
      assert.equal((await call('/api/node/config', options)).status, 403)
    }
  })

  it('refuses wrong passwords and then makes the address wait', async () => {
    const { login } = createNode()
    for (let i = 0; i < 5; i += 1) {
      const wrong = await login('not-the-password')
      assert.equal(wrong.status, 401)
      assert.equal(wrong.data.code, 'INVALID_ADMIN_PASSWORD')
    }
    assert.equal((await login()).status, 429)
    assert.equal((await login(PASSWORD, { from: 'internet' })).status, 200)
  })

  it('does not accept the password or a session from a foreign website', async () => {
    const { call, login } = createNode()
    const origin = 'https://attacker.example'
    assert.equal((await login(PASSWORD, { origin })).status, 403)
    const { token } = (await login()).data
    assert.equal(
      (await call('/api/node/config', { token, origin })).status,
      403
    )
  })

  it('never writes the password to the node log', async () => {
    const { login } = createNode()
    await login()
    await login('wrong-password-value')
    const log = fs.existsSync(nodeLogger.logFile)
      ? fs.readFileSync(nodeLogger.logFile, 'utf8')
      : ''
    assert.equal(log.includes(PASSWORD), false)
    assert.equal(log.includes('wrong-password-value'), false)
  })

  it('creates an invite once and keeps it over restarts', async () => {
    const store = createNodeConfigStore(path.join(tmpDir, 'fresh'))
    const start = () =>
      createApp(engine, {
        host: '0.0.0.0',
        configStore: store,
        nodeLogger,
        adminPassword: PASSWORD,
      })
    start()
    const [invite] = store.getNodeConfig().remoteInvites
    assert.match(invite, /^[0-9a-f]{32}$/)
    start()
    assert.deepEqual(store.getNodeConfig().remoteInvites, [invite])
  })

  it('keeps the data folder but saves other settings', async () => {
    const { call, login } = createNode()
    const { token } = (await login()).data
    const save = body =>
      call('/api/node/config', { method: 'POST', token, body })
    const { dataPath } = (await call('/api/node/config', { token })).data
    assert.equal((await save({ dataPath, capacityBytes: 5e9 })).status, 200)
    assert.equal(configStore.getNodeConfig().capacityBytes, 5e9)
    for (const body of [
      { dataPath: path.join(tmpDir, 'elsewhere') },
      { resetStorage: true },
    ]) {
      for (const url of ['/api/node/config', '/api/config']) {
        const result = await call(url, { method: 'POST', token, body })
        assert.equal(result.status, 403)
        assert.equal(result.data.code, 'DATA_PATH_LOCKED')
      }
    }
  })

  it('saves settings when the current data folder does not exist yet', async () => {
    const store = createNodeConfigStore(path.join(tmpDir, 'no-folder'))
    const dataPath = path.join(tmpDir, 'not-created')
    store.saveNodeConfigPatch({ dataPath })
    const { call, login } = createNode({ configStore: store })
    const { token } = (await login()).data
    for (const url of ['/api/node/config', '/api/config']) {
      const result = await call(url, {
        method: 'POST',
        token,
        body: { dataPath },
      })
      assert.equal(result.status, 200)
    }
    assert.equal(store.getNodeConfig().dataPath, dataPath)
    assert.equal(fs.existsSync(dataPath), false)
  })

  it('has no password endpoint when no password is set', async () => {
    const { call } = createNode({ adminPassword: undefined })
    const login = { method: 'POST', body: { password: PASSWORD } }
    assert.equal(
      (await call('/api/admin/login', { ...login, from: 'loopback' })).status,
      404
    )
    assert.equal((await call('/api/admin/login', login)).status, 403)
    const access = await call('/api/admin/access', { from: 'loopback' })
    assert.deepEqual(access.data, { mode: 'loopback', authorized: true })
  })

  it('names held files only to the administrator', async () => {
    const { cid } = await engine.publishFile(
      Buffer.from('private report'),
      'chat-file/secret-channel/report.txt',
      { ownerAddress: alice.address }
    )
    const open = createNode({ adminPassword: undefined })
    const locked = createNode()
    const { token } = (await locked.login()).data
    const holdings = async (node, options) =>
      (await node.call('/api/node/status', options)).data.holdings
    assert.deepEqual(await holdings(open, { from: 'lan' }), [])
    assert.deepEqual(await holdings(locked, { invite: INVITE }), [])
    for (const list of [
      await holdings(open, { from: 'loopback' }),
      await holdings(locked, { token }),
    ]) {
      assert.ok(list.some(item => item.cid === cid))
    }
  })

  it('sends live events only to those they concern', async () => {
    const wssRef = { current: null }
    const { runtime, login } = createNode({ wssRef, port: PORT })
    const { token } = (await login()).data
    const server = serve({
      fetch: runtime.app.fetch,
      port: PORT,
      hostname: '127.0.0.1',
    })
    wssRef.current = createWebSocketServer({
      engine,
      serverInstance: server,
      ...runtime,
    })
    bindEngineEvents({ engine, ...runtime })

    const connect = async ({ invite, identity, admin } = {}) => {
      const url = new URL(`ws://127.0.0.1:${PORT}/ws`)
      if (invite) url.searchParams.set('invite', invite)
      if (admin) url.searchParams.set('admin', admin)
      if (identity) {
        const auth = await buildAuthHeaders(identity, 'GET', '/ws')
        const [cert, timestamp, signature] = auth.Authorization.split(',')
        url.searchParams.set('cert', cert)
        url.searchParams.set('timestamp', timestamp)
        url.searchParams.set('signature', signature)
      }
      const socket = new WebSocket(url)
      const messages = []
      socket.on('message', raw => messages.push(JSON.parse(raw)))
      await new Promise((resolve, reject) => {
        socket.on('open', resolve)
        socket.on('error', reject)
      })
      return { socket, messages }
    }

    try {
      for (const options of [
        {},
        { invite: 'wrong', identity: alice },
        { invite: INVITE },
        { identity: alice },
        { admin: 'wrong' },
      ]) {
        await assert.rejects(
          connect(options),
          JSON.stringify(Object.keys(options))
        )
      }

      const [admin, owner, other] = await Promise.all([
        connect({ admin: token }),
        connect({ invite: INVITE, identity: alice }),
        connect({ invite: INVITE, identity: bob }),
      ])
      const { cid } = await engine.publishFile(
        Buffer.from('live event'),
        'alice-only.txt',
        { ownerAddress: alice.address }
      )
      runtime.wsBroadcast('download:error', {
        taskId: 'dl_test',
        ownerAddress: alice.address,
      })
      await runtime.broadcastNodeStatus()
      const done = Date.now() + 5000
      while (
        ![admin, owner, other].every(({ messages }) =>
          messages.some(item => item.event === 'node:status')
        ) &&
        Date.now() < done
      ) {
        await new Promise(resolve => setTimeout(resolve, 20))
      }

      const events = ({ messages }) => new Set(messages.map(item => item.event))
      for (const event of ['publish:success', 'download:error']) {
        assert.ok(events(admin).has(event))
        assert.ok(events(owner).has(event))
        assert.equal(events(other).has(event), false)
      }
      assert.ok(events(admin).has('node:log'))
      assert.equal(events(owner).has('node:log'), false)
      assert.ok(events(other).has('node:status'))
      const seen = JSON.stringify(other.messages)
      assert.equal(seen.includes(cid), false)
      assert.equal(seen.includes('alice-only'), false)
      for (const { socket } of [admin, owner, other]) socket.terminate()
    } finally {
      wssRef.current.close()
      server.close()
    }
  })
})
