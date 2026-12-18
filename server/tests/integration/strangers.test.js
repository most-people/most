// Stranger chat between two desktop engines on a local DHT testnet
// (docs/protocol/v2/strangers.md): match in the lobby, talk, one side leaves,
// and the other finds a new stranger with a new key pair.
import { it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import createTestnet from 'hyperdht/testnet.js'
import { MostBoxEngine } from '../../src/index.js'

async function waitFor(check, timeout = 30000) {
  const deadline = Date.now() + timeout
  for (;;) {
    const value = await check()
    if (value) return value
    if (Date.now() > deadline) throw new Error('timed out')
    await new Promise(resolve => setTimeout(resolve, 50))
  }
}

const ALICE = '0x' + '1'.repeat(40)
const BOB = '0x' + '2'.repeat(40)
const CAROL = '0x' + '3'.repeat(40)

it('matches two strangers, relays text and starts over after one leaves', async t => {
  const testnet = await createTestnet(3)
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-strangers-'))
  const engines = []
  t.after(async () => {
    await Promise.allSettled(engines.map(engine => engine.stop()))
    await testnet.destroy()
    fs.rmSync(directory, { recursive: true, force: true })
  })
  const start = async name => {
    const engine = new MostBoxEngine({
      dataPath: path.join(directory, name),
      bootstrap: testnet.bootstrap,
    })
    engines.push(engine)
    await engine.start()
    return engine
  }
  const one = await start('one')
  const two = await start('two')
  const filesBefore = fs.readdirSync(path.join(directory, 'one')).sort()

  one.startStrangers(ALICE)
  two.startStrangers(BOB)
  await waitFor(
    () =>
      one.getStrangers(ALICE).status === 'matched' &&
      two.getStrangers(BOB).status === 'matched'
  )

  one.sendStrangerMessage(ALICE, 'hello stranger')
  await waitFor(() => two.getStrangers(BOB).messages.length === 1)
  assert.deepEqual(
    two.getStrangers(BOB).messages.map(m => [m.from, m.text]),
    [['stranger', 'hello stranger']]
  )
  two.sendStrangerMessage(BOB, '你好')
  await waitFor(() => one.getStrangers(ALICE).messages.length === 2)

  // Bob leaves: Alice sees the chat end and keeps it until she moves on.
  two.leaveStrangers(BOB)
  assert.equal(two.getStrangers(BOB).status, 'idle')
  await waitFor(() => one.getStrangers(ALICE).status === 'ended')
  assert.equal(one.getStrangers(ALICE).messages.length, 2)

  // A second user of the same node can be matched with Alice on "next".
  one.nextStranger(ALICE)
  assert.equal(one.getStrangers(ALICE).messages.length, 0)
  two.startStrangers(CAROL)
  await waitFor(
    () =>
      one.getStrangers(ALICE).status === 'matched' &&
      two.getStrangers(CAROL).status === 'matched'
  )
  one.leaveStrangers(ALICE)
  two.leaveStrangers(CAROL)

  // S3: nothing about the chat was written to the data directory.
  assert.deepEqual(
    fs.readdirSync(path.join(directory, 'one')).sort(),
    filesBefore
  )
})

it('requires a user and refuses to send without a match', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-strangers-'))
  const engine = new MostBoxEngine({
    dataPath: directory,
    disableNetwork: true,
  })
  t.after(async () => {
    await engine.stop()
    fs.rmSync(directory, { recursive: true, force: true })
  })
  await engine.start()
  assert.throws(() => engine.startStrangers(''), { code: 'LOGIN_REQUIRED' })
  assert.throws(() => engine.sendStrangerMessage(ALICE, 'hi'), {
    code: 'NOT_MATCHED',
  })
  assert.equal(engine.getStrangers(ALICE).status, 'idle')
})
