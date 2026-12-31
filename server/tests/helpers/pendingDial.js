import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { it } from 'node:test'

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

// Two real swarms on a local DHT. `larger` has the larger public key, the side
// that upstream Hyperswarm lets refuse the other's connection while it dials.
export function testPendingDial(packageUrl) {
  const require = createRequire(packageUrl)
  const Hyperswarm = require('hyperswarm')
  const createTestnet = createRequire(require.resolve('hyperswarm'))(
    'hyperdht/testnet.js'
  )

  async function pair(t) {
    const testnet = await createTestnet(3)
    const swarms = [1, 2].map(
      seed =>
        new Hyperswarm({
          seed: Buffer.alloc(32, seed),
          bootstrap: testnet.bootstrap,
        })
    )
    t.after(async () => {
      await Promise.all(swarms.map(swarm => swarm.destroy({ force: true })))
      await testnet.destroy()
    })
    for (const swarm of swarms) {
      swarm.on('connection', conn => conn.on('error', () => {}))
      await swarm.listen()
    }
    return swarms.sort((a, b) =>
      Buffer.compare(a.keyPair.publicKey, b.keyPair.publicKey)
    )
  }

  // Answers the other side's dial after `ms` (never when it is Infinity).
  const answerAfter = (swarm, ms) => {
    swarm.server.firewall = () =>
      new Promise(resolve => {
        if (ms !== Infinity) setTimeout(resolve, ms, false)
      })
  }
  const dial = (from, to) => from.joinPeer(to.keyPair.publicKey)

  it('takes the connection of a peer whose own dial hangs', async t => {
    const [smaller, larger] = await pair(t)
    answerAfter(smaller, Infinity)
    dial(larger, smaller)
    await sleep(300)
    assert.equal(larger.connecting, 1, 'our dial is pending')

    const received = new Promise(resolve =>
      larger.on('connection', conn => conn.once('data', resolve))
    )
    let opened = 0
    smaller.on('connection', conn => {
      opened += 1
      conn.write('hello')
    })
    dial(smaller, larger)
    const data = await Promise.race([received, sleep(4000)])
    assert.equal(data?.toString(), 'hello', 'nothing sent meanwhile is lost')
    assert.equal(opened, 1, 'the peer did not have to dial again')
    assert.equal(larger.connections.size, 1)
  })

  it(
    'keeps one shared connection when both sides dial at once',
    { concurrency: true },
    async t => {
      // Around the moment our dial opens, and around the 1 s it is given.
      const run = ms =>
        t.test(`our dial is answered after ${ms} ms`, async t => {
          const [smaller, larger] = await pair(t)
          answerAfter(smaller, ms)
          dial(larger, smaller)
          dial(smaller, larger)
          await sleep(3000)
          assert.equal(smaller.connections.size, 1)
          assert.equal(larger.connections.size, 1)
          const [a] = smaller.connections
          const [b] = larger.connections
          assert.deepEqual(a.handshakeHash, b.handshakeHash, 'the same one')
          const echoed = new Promise(resolve => a.once('data', resolve))
          b.write('ping')
          const data = await Promise.race([echoed, sleep(1000)])
          assert.equal(data?.toString(), 'ping')
        })
      await Promise.all([0, 5, 50, 500, 950, 1000, 1050, 1500].map(run))
    }
  )
}
