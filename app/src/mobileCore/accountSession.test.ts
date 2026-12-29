import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  createMobileIdentity,
  isUsableDevice,
  normalizeGuestMerges,
  readDeviceCertWindow,
  readStoredIdentity,
} from '../remoteNode/identity'
import {
  recoverPersonalSignAddress,
  verifyDeviceCertP2P,
} from '../../backend/device-cert.mjs'
import { buildGuestMergeMessage } from '../../../server/src/core/guestMerge.js'
import { AccountSession, LOCAL_NODE } from './accountSession'
import type { GuestMerge, MobileIdentity } from './types'

const DAY = 24 * 60 * 60 * 1000
const URL_A = 'https://a.example'

/** Storage that survives a "restart", with what the app does around it. */
function createDevice(options: { guests?: boolean; native?: boolean } = {}) {
  const saved = { identity: 'null', merges: '[]' }
  const device = {
    saved,
    failSave: false,
    secrets: 0,
    session: () =>
      new AccountSession({
        guests: options.guests !== false,
        guestNodes: options.native === false ? [] : [LOCAL_NODE],
        randomSecret: () =>
          `0x${String((device.secrets += 1)).padStart(64, '0')}`,
        guestName: async () => suffix => `Guest ${suffix}`,
        loadIdentity: async () =>
          readStoredIdentity(JSON.parse(saved.identity)),
        loadMerges: async () => normalizeGuestMerges(JSON.parse(saved.merges)),
        save: async (identity, merges) => {
          if (device.failSave) throw new Error('disk full')
          saved.identity = JSON.stringify(identity)
          saved.merges = JSON.stringify(merges)
        },
      }),
    async start() {
      const session = device.session()
      await session.load()
      return session
    },
    merges: () => JSON.parse(saved.merges) as GuestMerge[],
  }
  return device
}

function createCore(mergeError?: Error) {
  const calls: string[] = []
  return {
    calls,
    merges: [] as GuestMerge[],
    async mergeGuest(merge: GuestMerge) {
      calls.push('merge')
      if (mergeError) throw mergeError
      this.merges.push(merge)
    },
    async registerAccountSync(identity: MobileIdentity) {
      calls.push(`register ${identity.username}`)
    },
    async unregisterAccountSync(address: string) {
      calls.push(`unregister ${address || 'all'}`)
    },
  }
}

const account = (name: string, now?: number) =>
  createMobileIdentity(name, 'password', {
    deriveChatSeed: async () =>
      `0x${Buffer.from(name).toString('hex').padEnd(64, '0')}`,
    now,
  })

describe('account session', () => {
  it('starts as a guest and stays the same guest', async () => {
    const device = createDevice()
    const first = await device.start()
    assert.ok(first.identity?.guest)
    assert.equal(
      first.identity.username,
      `Guest ${first.identity.address.slice(-4).toLowerCase()}`
    )
    const cert = verifyDeviceCertP2P(first.identity.device.cert)
    assert.equal(cert.ok, true)
    assert.equal(cert.address, first.identity.address.toLowerCase())
    assert.equal(isUsableDevice(first.identity.device), true)
    const second = await device.start()
    assert.deepEqual(second.identity, first.identity)
    assert.equal(device.secrets, 1)
  })

  it('makes no guest where the product has none', async () => {
    const session = await createDevice({ guests: false }).start()
    assert.equal(session.identity, null)
    assert.equal(session.loginExpired, false)
  })

  it('renews a guest whose certificate ran out while the app was closed', async t => {
    const device = createDevice()
    const before = (await device.start()).identity
    assert.ok(before)
    t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 40 * DAY })
    assert.equal(isUsableDevice(before.device), false)
    const after = (await device.start()).identity
    assert.equal(after?.address, before.address)
    assert.equal(after?.device.publicKey, before.device.publicKey)
    assert.equal(isUsableDevice(after?.device), true)
    assert.equal(readDeviceCertWindow(after!.device.cert)?.ttlMs, 30 * DAY)
  })

  it('never puts a guest where an account expired or cannot be read', async () => {
    const expired = await account('alice', Date.now() - 31 * DAY)
    for (const stored of [
      JSON.stringify(expired),
      JSON.stringify({ ...expired, version: 1 }),
      '{"username":"alice"}',
    ]) {
      const device = createDevice()
      device.saved.identity = stored
      const session = await device.start()
      assert.equal(session.identity, null)
      assert.equal(session.loginExpired, true)
      assert.equal(device.saved.identity, stored)
      const core = createCore()
      await session.prepareLocal(core)
      assert.deepEqual(core.calls, [], 'the account stays on the node')
      await session.signedIn(await account('alice'))
      assert.equal(session.loginExpired, false)
      assert.deepEqual(device.merges(), [])
    }
  })

  it('approves the merge for one account and forgets the guest key', async () => {
    const device = createDevice()
    const session = await device.start()
    const guest = session.identity!
    const alice = await account('alice')
    await session.useNode(URL_A)
    await session.signedIn(alice)
    const [merge] = device.merges()
    assert.deepEqual(merge.nodes, [LOCAL_NODE, URL_A])
    assert.equal(merge.guest, guest.address)
    const saved = device.saved.identity + device.saved.merges
    assert.equal(saved.includes(guest.guest!.secret.slice(2)), false)
    assert.equal(saved.includes(guest.device.secretKey), false)
    const signerFor = (accountAddress: string) =>
      recoverPersonalSignAddress(
        buildGuestMergeMessage(merge.guest, accountAddress),
        merge.signature
      )
    assert.equal(signerFor(merge.account), guest.address.toLowerCase())
    const bob = (await account('bob')).address
    assert.notEqual(signerFor(bob), guest.address.toLowerCase())
  })

  it('stays a guest when saving the sign-in fails', async () => {
    const device = createDevice()
    const session = await device.start()
    const guest = session.identity
    device.failSave = true
    await assert.rejects(session.signedIn(await account('alice')), /disk full/)
    assert.equal(session.identity, guest)
    device.failSave = false
    assert.deepEqual((await device.start()).identity, guest)
  })

  it('continues the merge on every node after a crash', async () => {
    const device = createDevice()
    let session = await device.start()
    await session.useNode(URL_A)
    await session.signedIn(await account('alice'))

    // Killed before anything moved.
    session = await device.start()
    assert.equal(session.identity?.username, 'alice')
    const local = createCore()
    await session.prepareLocal(local)
    assert.deepEqual(local.calls, ['merge'])
    assert.deepEqual(device.merges()[0].nodes, [URL_A])

    // Killed again after the node moved it, before that was saved: repeated.
    device.failSave = true
    await session.settle(createCore(), URL_A)
    device.failSave = false
    session = await device.start()
    const remote = createCore()
    await session.settle(remote, URL_A)
    assert.deepEqual(remote.calls, ['register alice', 'merge'])
    assert.deepEqual(device.merges(), [])
    await session.settle(remote, URL_A)
    assert.equal(remote.merges.length, 1)
  })

  it('keeps the guest data waiting on a node that cannot merge yet', async () => {
    const device = createDevice({ native: false })
    let session = await device.start()
    await session.useNode(URL_A)
    await session.signedIn(await account('alice'))
    const missing = Object.assign(new Error('Not found'), { code: 'HTTP_404' })
    await session.settle(createCore(missing), URL_A)
    assert.equal(session.mergeError, 'unsupported')
    await session.settle(createCore(new Error('offline')), URL_A)
    assert.equal(session.mergeError, 'failed')
    assert.deepEqual(device.merges()[0].nodes, [URL_A])

    // The node was updated.
    session = await device.start()
    await session.settle(createCore(), URL_A)
    assert.equal(session.mergeError, undefined)
    assert.deepEqual(device.merges(), [])
  })

  it('continues as a new guest after signing out', async () => {
    const device = createDevice()
    const session = await device.start()
    const first = session.identity
    await session.signedIn(await account('alice'))
    await session.signedOut()
    assert.ok(session.identity?.guest)
    assert.notEqual(session.identity.address, first?.address)
    assert.deepEqual(session.identity.guest.nodes, [LOCAL_NODE])

    // What the first guest promised to alice moves before this guest gets the
    // built-in node, and no account stays open there.
    const core = createCore()
    await session.prepareLocal(core)
    assert.deepEqual(core.calls, ['merge', 'unregister all'])
    assert.equal(core.merges[0].guest, first?.address)
    // A guest is not synced anywhere, and never merges for an account.
    await session.settle(core, URL_A)
    assert.equal(core.calls.length, 2)
  })

  it('merges only into the account the guest signed in to', async () => {
    const device = createDevice({ native: false })
    const session = await device.start()
    await session.useNode(URL_A)
    await session.signedIn(await account('alice'))
    await session.signedOut()
    await session.signedIn(await account('bob'))
    const core = createCore()
    await session.settle(core, URL_A)
    assert.deepEqual(core.calls, ['register bob'])
    await session.signedOut()
    await session.signedIn(await account('alice'))
    await session.settle(core, URL_A)
    assert.deepEqual(core.calls.slice(1), ['register alice', 'merge'])
    assert.deepEqual(device.merges(), [])
  })
})
