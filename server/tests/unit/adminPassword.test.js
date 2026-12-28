import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  ADMIN_SESSION_MS,
  createAdminPassword,
} from '../../src/http/adminPassword.js'

const PASSWORD = 'correct horse'

function create() {
  const clock = { time: 1_000_000 }
  return {
    clock,
    admin: createAdminPassword(PASSWORD, { now: () => clock.time }),
  }
}

describe('administration password', () => {
  it('is off when not set, and refuses an empty or short one', () => {
    assert.equal(createAdminPassword(undefined), null)
    for (const value of ['', '1234567']) {
      assert.throws(() => createAdminPassword(value), /at least 8 characters/)
    }
  })

  it('gives a session that ends after 12 hours or on sign-out', () => {
    const { admin, clock } = create()
    const first = admin.login(PASSWORD, 'a')
    const second = admin.login(PASSWORD, 'a')
    assert.notEqual(first.token, second.token)
    assert.equal(admin.verify(first.token), true)
    assert.equal(admin.verify('0'.repeat(64)), false)
    for (const missing of ['', undefined, null]) {
      assert.equal(admin.verify(missing), false)
    }

    admin.logout(first.token)
    assert.equal(admin.verify(first.token), false)

    clock.time += ADMIN_SESSION_MS - 1
    assert.equal(admin.verify(second.token), true)
    clock.time += 1
    assert.equal(admin.verify(second.token), false)
  })

  it('makes an address wait after five wrong passwords, and only that one', () => {
    const { admin, clock } = create()
    for (let i = 0; i < 5; i += 1) {
      assert.equal(admin.login(`wrong ${i}`, 'a'), null)
    }
    // Even the right password waits, so guessing gives no answer.
    assert.deepEqual(admin.login(PASSWORD, 'a'), { retryAfterSeconds: 60 })
    assert.ok(admin.login(PASSWORD, 'b').token)
    clock.time += 60_000
    assert.ok(admin.login(PASSWORD, 'a').token)
  })

  it('starts counting again after a correct password', () => {
    const { admin } = create()
    for (let round = 0; round < 3; round += 1) {
      for (let i = 0; i < 4; i += 1) admin.login('wrong', 'a')
      assert.ok(admin.login(PASSWORD, 'a').token)
    }
  })

  it('rejects passwords that are not text', () => {
    const { admin } = create()
    for (const value of [undefined, null, 1, {}, [PASSWORD]]) {
      assert.equal(admin.login(value, 'a'), null)
      admin.login(PASSWORD, 'a')
    }
  })
})
