import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const USERNAME = 'unlock-user'
const PASSWORD = '床前明月光疑是地上霜举头望明月低头思故乡'

class MemoryStorage {
  #items = new Map()
  getItem(key) {
    return this.#items.has(key) ? this.#items.get(key) : null
  }
  setItem(key, value) {
    this.#items.set(key, String(value))
  }
  removeItem(key) {
    this.#items.delete(key)
  }
}

async function loadModules() {
  globalThis.localStorage = new MemoryStorage()
  const bundle = async entry => {
    const result = await build({
      entryPoints: [fileURLToPath(new URL(entry, import.meta.url))],
      bundle: true,
      format: 'esm',
      platform: 'node',
      write: false,
      logLevel: 'silent',
      // 打成单文件 ESM 后，依赖里的 CommonJS require 需要一个真实的解析基准。
      banner: {
        js: `import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(${JSON.stringify(pathToFileURL(`${process.cwd()}/index.js`).href)});`,
      },
      alias: {
        '~server': fileURLToPath(new URL('../../server', import.meta.url)),
        '~': fileURLToPath(new URL('..', import.meta.url)),
      },
    })
    return import(
      `data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`
    )
  }
  const { useUserStore } = await bundle('../stores/userStore.ts')
  return { useUserStore }
}

async function waitFor(check) {
  const deadline = Date.now() + 10000
  while (!check()) {
    if (Date.now() > deadline) throw new Error('timed out')
    await new Promise(resolve => setTimeout(resolve, 10))
  }
}

async function signIn(useUserStore) {
  const state = () => useUserStore.getState()
  state().setLoginUsername(USERNAME)
  state().setLoginPassword(PASSWORD)
  await state().previewLoginIdentity()
  return state().loginUser()
}

test('login persists device credentials but keeps the seed only in memory', async () => {
  const { useUserStore } = await loadModules()
  const identity = await signIn(useUserStore)

  assert.ok(identity?.device.cert)
  const stored = JSON.parse(localStorage.getItem('mostbox_identity'))
  assert.equal('danger' in stored, false)
  assert.ok(stored.syncKey && stored.syncTopic && stored.publicKeys)
  const { seed } = useUserStore.getState()
  assert.match(seed, /^0x[0-9a-f]{64}$/)
  assert.equal(JSON.stringify(stored).includes(seed), false)
})

test('a reload drops the seed and unlocking needs the right password', async () => {
  const { useUserStore } = await loadModules()
  await signIn(useUserStore)
  const state = () => useUserStore.getState()

  state().initializeUser()
  assert.equal(state().seed, null)
  assert.ok(state().identity)

  let settled = false
  const pending = state()
    .unlockSeed()
    .then(seed => {
      settled = true
      return seed
    })
  // Checking for an invite identity runs scrypt before the prompt opens.
  await waitFor(() => state().unlockOpen)

  await state().submitUnlock('')
  assert.equal(state().unlockError, 'unlock.error.passwordRequired')
  await state().submitUnlock('this is definitely not the password')
  assert.equal(state().unlockError, 'unlock.error.wrongPassword')
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(settled, false)
  assert.equal(state().unlockOpen, true)

  await state().submitUnlock(PASSWORD)
  const seed = await pending
  assert.match(seed, /^0x[0-9a-f]{64}$/)
  assert.equal(state().unlockOpen, false)
  assert.equal(state().unlockError, '')
  assert.equal(await state().unlockSeed(), seed)
})

test('cancelling the unlock resolves callers with null', async () => {
  const { useUserStore } = await loadModules()
  await signIn(useUserStore)
  const state = () => useUserStore.getState()
  state().initializeUser()

  const first = state().unlockSeed()
  const second = state().unlockSeed()
  state().cancelUnlock()
  assert.equal(await first, null)
  assert.equal(await second, null)
  assert.equal(state().unlockOpen, false)
})

test('logging out clears the seed and rejects unlocking', async () => {
  const { useUserStore } = await loadModules()
  await signIn(useUserStore)
  const state = () => useUserStore.getState()

  const pendingBefore = (state().initializeUser(), state().unlockSeed())
  await state().logoutUser()
  assert.equal(await pendingBefore, null)
  assert.equal(state().seed, null)
  assert.equal(state().identity, null)
  assert.equal(localStorage.getItem('mostbox_identity'), null)
  assert.equal(await state().unlockSeed(), null)
})

test('a certificate close to expiry asks for the password and is renewed', async () => {
  const { useUserStore } = await loadModules()
  const { createLoginSession } = await import(
    new URL('../../server/src/utils/userIdentity.js', import.meta.url).href
  )
  const old = await createLoginSession(USERNAME, PASSWORD, {
    now: Date.now() - 29 * 24 * 60 * 60 * 1000,
  })
  localStorage.setItem('mostbox_identity', JSON.stringify(old.identity))
  const state = () => useUserStore.getState()

  state().initializeUser()
  await waitFor(() => state().unlockOpen)

  await state().submitUnlock(PASSWORD)
  for (
    let i = 0;
    i < 50 && state().identity.device.cert === old.identity.device.cert;
    i++
  ) {
    await new Promise(resolve => setTimeout(resolve, 20))
  }
  const renewed = state().identity
  assert.notEqual(renewed.device.cert, old.identity.device.cert)
  assert.equal(renewed.device.publicKey, old.identity.device.publicKey)
  assert.equal(renewed.device.secretKey, old.identity.device.secretKey)
  const expiresAt = JSON.parse(
    Buffer.from(renewed.device.cert.split('.')[1], 'base64url').toString()
  ).expiresAt
  assert.ok(expiresAt - Date.now() > 29 * 24 * 60 * 60 * 1000)
  assert.equal(
    JSON.parse(localStorage.getItem('mostbox_identity')).device.cert,
    renewed.device.cert
  )
})

test('a fresh certificate does not prompt for the password', async () => {
  const { useUserStore } = await loadModules()
  await signIn(useUserStore)
  useUserStore.getState().initializeUser()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(useUserStore.getState().unlockOpen, false)
})

test('an invite identity with an empty password unlocks without a prompt', async () => {
  const { useUserStore } = await loadModules()
  const { createLoginSession } =
    await import('../../server/src/utils/userIdentity.js')
  const { identity, danger } = await createLoginSession('invite-uid', '')
  const state = () => useUserStore.getState()
  state().setUserIdentity(identity, danger)

  state().initializeUser()
  assert.equal(state().seed, null)

  const seed = await state().unlockSeed()
  assert.equal(seed, danger)
  assert.equal(state().unlockOpen, false)
  assert.equal(state().seed, danger)
})

test('a stored v1 identity is dropped so the user signs in again', async () => {
  const { useUserStore } = await loadModules()
  const identity = await signIn(useUserStore)
  const v1 = { ...identity }
  delete v1.version
  localStorage.setItem('mostbox_identity', JSON.stringify(v1))

  useUserStore.getState().initializeUser()
  assert.equal(useUserStore.getState().identity, null)
  assert.equal(localStorage.getItem('mostbox_identity'), null)
})

test('logging out asks the node to stop syncing the account first', async () => {
  const { useUserStore } = await loadModules()
  await signIn(useUserStore)
  const state = () => useUserStore.getState()
  const requests = []
  const realFetch = globalThis.fetch
  // The API layer needs a page and a node address to build request URLs.
  globalThis.window = { location: new URL('http://127.0.0.1:2020/') }
  localStorage.setItem('mostbox_backend_url', 'http://127.0.0.1:1976')
  globalThis.fetch = async input => {
    const request = input instanceof Request ? input : new Request(input)
    requests.push({
      method: request.method,
      path: new URL(request.url).pathname,
      signed: Boolean(request.headers.get('authorization')),
      signedIn: Boolean(state().identity),
    })
    return new Response('{"success":true}', {
      headers: { 'content-type': 'application/json' },
    })
  }
  try {
    await state().logoutUser()
  } finally {
    globalThis.fetch = realFetch
    delete globalThis.window
  }
  const unregister = requests.find(
    item => item.method === 'DELETE' && item.path === '/api/user/sync'
  )
  assert.ok(unregister, 'DELETE /api/user/sync was not sent')
  assert.equal(unregister.signed, true)
  assert.equal(unregister.signedIn, true)
  assert.equal(state().identity, null)
})
