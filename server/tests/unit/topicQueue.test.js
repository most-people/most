// The queue replaces internals of Hyperswarm, so these tests run it on the
// installed package; only the DHT queries are stand-ins that end on command.
import { afterEach, it } from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import Hyperswarm from 'hyperswarm'
import createTestnet from 'hyperdht/testnet.js'
import { queueTopicLookups } from '../../src/core/topicQueue.js'

const cleanups = []
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()()
})

async function setup() {
  const testnet = await createTestnet(3, { host: '127.0.0.1' })
  const swarm = new Hyperswarm({ bootstrap: testnet.bootstrap })
  queueTopicLookups(swarm)
  await swarm.listen()
  const queries = []
  const start = kind => topic => {
    let end
    const ended = new Promise(resolve => {
      end = resolve
    })
    const query = {
      kind,
      name: topic[0],
      running: true,
      closestNodes: [],
      destroy: () => query.end(),
      end: () => {
        query.running = false
        end()
      },
      async *[Symbol.asyncIterator]() {
        await ended
        yield* []
      },
    }
    queries.push(query)
    return query
  }
  swarm.dht.announce = start('announce')
  swarm.dht.lookup = start('lookup')
  swarm.dht.lookupAndUnannounce = start('lookup')
  swarm.dht.unannounce = async () => {}
  cleanups.push(async () => {
    const closed = swarm.destroy()
    for (const query of queries) query.end()
    await closed
    await testnet.destroy()
  })
  const running = () => queries.filter(query => query.running)
  return { swarm, queries, running, names: () => running().map(q => q.name) }
}

const topic = name => Buffer.alloc(32, name)
const settle = () => sleep(20)

it('runs a limited number of lookups and then the next ones', async () => {
  const { swarm, queries, running } = await setup()
  for (let i = 1; i <= 30; i += 1) swarm.join(topic(i), { restored: true })
  await settle()
  const limit = running().length
  assert.ok(limit > 0 && limit < 30)

  running()[0].end()
  await settle()
  assert.equal(running().length, limit)
  while (running().length > 0) {
    for (const query of running()) query.end()
    await settle()
  }
  assert.deepEqual(
    queries.map(query => query.name),
    Array.from({ length: 30 }, (_, i) => i + 1)
  )
})

it('does not let a new topic or a download wait for restored ones', async () => {
  const { swarm, names } = await setup()
  for (let i = 1; i <= 30; i += 1) swarm.join(topic(i), { restored: true })
  swarm.join(topic(100))
  swarm.join(topic(101), { server: false, client: true })
  await settle()
  assert.ok(names().includes(100))
  assert.ok(names().includes(101))
})

it('announces restored topics before looking others up again', async () => {
  const { swarm, queries, running } = await setup()
  const first = swarm.join(topic(1), { restored: true })
  await settle()
  running()[0].end()
  await first.flushed()
  for (let i = 2; i <= 13; i += 1) swarm.join(topic(i), { restored: true })
  first.refresh()
  swarm.join(topic(14), { restored: true })
  await settle()
  while (running().length > 0) {
    running()[0].end()
    await settle()
  }
  assert.deepEqual(
    queries.slice(-2).map(query => query.name),
    [14, 1]
  )
})

it('leaves a topic that is still waiting at once, without a lookup', async () => {
  const { swarm, queries, running } = await setup()
  for (let i = 1; i <= 30; i += 1) swarm.join(topic(i), { restored: true })
  await settle()
  assert.equal(
    queries.some(query => query.name === 30),
    false
  )
  await Promise.race([
    swarm.leave(topic(30)),
    sleep(2000).then(() => assert.fail('leaving waited for its turn')),
  ])
  while (running().length > 0) {
    for (const query of running()) query.end()
    await settle()
  }
  assert.equal(
    queries.some(query => query.name === 30),
    false
  )
})

it('announces a downloaded file once it is held', async () => {
  const { swarm, running } = await setup()
  const session = swarm.join(topic(1), { server: false, client: true })
  await settle()
  assert.deepEqual(
    running().map(query => query.kind),
    ['lookup']
  )
  session.refresh({ server: true, client: true })
  await settle()
  assert.deepEqual(
    running().map(query => query.kind),
    ['announce']
  )
})

it('joins a topic again after leaving it', async () => {
  const { swarm, names, running } = await setup()
  swarm.join(topic(1))
  await settle()
  await swarm.leave(topic(1))
  assert.equal(running().length, 0)
  swarm.join(topic(1))
  await settle()
  assert.deepEqual(names(), [1])
})
