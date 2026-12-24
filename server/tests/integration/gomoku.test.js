// Random-match Gomoku between two desktop engines on a local DHT testnet
// (docs/protocol/v2/gomoku.md): match in the lobby, play and chat, one side
// leaves, and the other finds a new opponent with a new key pair.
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

it('matches two players, plays moves, chats and starts over after one leaves', async t => {
  const testnet = await createTestnet(3)
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-gomoku-'))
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

  one.startGomoku(ALICE, 'blocked')
  two.startGomoku(BOB, 'blocked')
  await waitFor(
    () =>
      one.getGomoku(ALICE).status === 'matched' &&
      two.getGomoku(BOB).status === 'matched'
  )
  const aliceGame = one.getGomoku(ALICE).game
  const bobGame = two.getGomoku(BOB).game
  assert.deepEqual(aliceGame.cells, bobGame.cells)
  assert.notEqual(aliceGame.myColor, bobGame.myColor)
  assert.equal(one.getGomoku(ALICE).mode, 'blocked')
  assert.ok(aliceGame.cells.filter(cell => cell === 3).length >= 6)

  // Four moves, alternating whoever is to move, boards stay equal.
  const players = [
    { engine: one, owner: ALICE },
    { engine: two, owner: BOB },
  ]
  for (let ply = 0; ply < 4; ply++) {
    const game = one.getGomoku(ALICE).game
    if (!game.turn) break
    const mover = players.find(
      p => p.engine.getGomoku(p.owner).game.myColor === game.turn
    )
    const cell = game.cells.indexOf(0)
    mover.engine.playGomokuMove(mover.owner, cell)
    await waitFor(
      () =>
        one.getGomoku(ALICE).game.moves === game.moves + 1 &&
        two.getGomoku(BOB).game.moves === game.moves + 1
    )
    assert.deepEqual(
      one.getGomoku(ALICE).game.cells,
      two.getGomoku(BOB).game.cells
    )
  }

  one.sendGomokuMessage(ALICE, 'good move')
  await waitFor(() => two.getGomoku(BOB).messages.length === 1)
  assert.deepEqual(
    two.getGomoku(BOB).messages.map(m => [m.from, m.text]),
    [['opponent', 'good move']]
  )

  // Bob leaves: Alice sees the game end and keeps it until she moves on.
  two.leaveGomoku(BOB)
  assert.equal(two.getGomoku(BOB).status, 'idle')
  await waitFor(() => one.getGomoku(ALICE).status === 'ended')
  assert.equal(one.getGomoku(ALICE).endReason, 'left')
  assert.ok(one.getGomoku(ALICE).game)

  // A second user of the same node can be matched with Alice on "next".
  one.nextGomoku(ALICE)
  assert.equal(one.getGomoku(ALICE).game, null)
  // Modes share one lobby: Carol picked another one.
  two.startGomoku(CAROL, 'normal')
  await waitFor(
    () =>
      one.getGomoku(ALICE).status === 'matched' &&
      two.getGomoku(CAROL).status === 'matched'
  )
  assert.equal(one.getGomoku(ALICE).mode, two.getGomoku(CAROL).mode)
  assert.deepEqual(
    one.getGomoku(ALICE).game.cells,
    two.getGomoku(CAROL).game.cells
  )

  // Carol's message is filtered; Alice blocks her: the game ends on both
  // sides and Carol's messages disappear from Alice's state.
  two.sendGomokuMessage(CAROL, 'fuck you')
  await waitFor(() => one.getGomoku(ALICE).messages.length === 1)
  assert.equal(one.getGomoku(ALICE).messages[0].text, '＊＊＊＊ you')
  const blocked = one.blockGomoku(ALICE)
  assert.equal(blocked.status, 'ended')
  assert.equal(blocked.endReason, 'blocked')
  assert.deepEqual(blocked.messages, [])
  await waitFor(() => two.getGomoku(CAROL).status === 'ended')
  assert.equal(two.getGomoku(CAROL).endReason, 'left')
  one.leaveGomoku(ALICE)
  two.leaveGomoku(CAROL)

  // S3: nothing about the game was written to the data directory.
  assert.deepEqual(
    fs.readdirSync(path.join(directory, 'one')).sort(),
    filesBefore
  )
})

it('requires a user and refuses to play without a match', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-gomoku-'))
  const engine = new MostBoxEngine({
    dataPath: directory,
    disableNetwork: true,
  })
  t.after(async () => {
    await engine.stop()
    fs.rmSync(directory, { recursive: true, force: true })
  })
  await engine.start()
  assert.throws(() => engine.startGomoku(''), { code: 'LOGIN_REQUIRED' })
  assert.throws(() => engine.sendGomokuMessage(ALICE, 'hi'), {
    code: 'NOT_MATCHED',
  })
  assert.throws(() => engine.playGomokuMove(ALICE, 112), {
    code: 'NOT_MATCHED',
  })
  assert.throws(() => engine.blockGomoku(ALICE), { code: 'NOT_MATCHED' })
  assert.equal(engine.getGomoku(ALICE).status, 'idle')
  assert.equal(engine.getGomoku(ALICE).game, null)
})
