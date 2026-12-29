import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const projectDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
)

function read(relativePath) {
  return fs.readFileSync(path.join(projectDir, relativePath), 'utf8')
}

test('native store entry creates the profile-aware mobile node client', () => {
  const source = read('src/mobileCore/createMostBoxCore.ts')

  assert.match(source, /from '\.\/mobileClient'/)
  assert.match(source, /remoteEnabled: PRODUCT_PROFILE\.features\.remoteNode/)
  // Without chat, signing in must not bring in the groups of the account.
  assert.match(source, /chatEnabled: PRODUCT_PROFILE\.features\.chat/)
})

test('native shares the web connect and sign-in pages, gated by profile', () => {
  const appSource = read('App.tsx')
  const nodeSource = read('src/features/node/NodeScreen.tsx')
  const connectSource = read('src/features/node/ConnectScreen.tsx')

  assert.match(nodeSource, /<ConnectScreen\s[^>]*localNode/)
  assert.match(appSource, /nodeView === 'login' \? \(\s+<LoginScreen/)
  assert.match(
    connectSource,
    /remoteEnabled = PRODUCT_PROFILE\.features\.remoteNode/
  )
  assert.match(connectSource, /\{remoteEnabled \? \(/)
})

test('native app configuration contains no remote identity storage plugin', () => {
  const packageJson = JSON.parse(read('package.json'))
  const appJson = JSON.parse(read('app.json'))

  assert.equal(packageJson.dependencies['expo-secure-store'], undefined)
  assert.equal(appJson.expo.plugins.includes('expo-secure-store'), false)
})

test('Expo Web keeps its remote node client and connection controls', () => {
  const coreSource = read('src/mobileCore/createMostBoxCore.web.ts')
  const clientSource = read('src/mobileCore/mobileClient.ts')
  const connectSource = read('src/features/node/ConnectScreen.tsx')
  const loginSource = read('src/features/node/LoginScreen.tsx')
  const storageSource = read('src/remoteNode/storage.web.ts')

  assert.match(coreSource, /from '\.\/mobileClient'/)
  assert.match(coreSource, /remoteOnly: true/)
  assert.match(clientSource, /from '\.\.\/remoteNode\/storage'/)
  assert.match(connectSource, /client\.connectRemote/)
  assert.match(connectSource, /client\.disconnect/)
  assert.match(loginSource, /client\.signIn/)
  // The invite code is a secret: never shown in clear text.
  assert.match(connectSource, /secureTextEntry\s+value=\{inviteInput\}/)
  assert.match(storageSource, /localStorage/)
  assert.equal(
    fs.existsSync(path.join(projectDir, 'src/remoteNode/storage.ts')),
    true
  )
})

test('relay setting is profile-gated and off in the mainland store profile', () => {
  const source = read('src/features/node/NodeScreen.tsx')
  const profiles = JSON.parse(read('product-profiles.json'))

  assert.match(
    source,
    /PRODUCT_PROFILE\.features\.relay &&\s+client\.getRelayPublicKey \? \(\s+<RelaySection/
  )
  assert.equal(profiles.most.features.relay, true)
  assert.equal(profiles.inkbox.features.relay, false)
})
