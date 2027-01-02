// The queue replaces internals of Hyperswarm, so these tests run it on the
// installed package; only the DHT queries are stand-ins that end on command.
import { afterEach, it, mock } from 'node:test'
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
  const queries = []
  const start =
    kind =>
    (topic, ...args) => {
      let end
      const ended = new Promise(resolve => {
        end = resolve
      })
      const query = {
        kind,
        name: topic[0],
        running: true,
        options: args.at(-1),
        closestNodes: Array.from({ length: 20 }, (_, i) => ({ port: i })),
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
  queueTopicLookups(swarm)
  await swarm.listen()
  cleanups.push(async () => {
    const closed = swarm.destroy()
    for (const query of queries) query.end()
    await closed
    await testnet.destroy()
  })
  const running = () => queries.filter(query => query.running)
  const finishAll = async () => {
    while (running().length > 0) {
      for (const query of running()) query.end()
      await settle()
    }
  }
  const names = () => running().map(query => query.name)
  return { swarm, queries, running, names, finishAll }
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

it('renews an announce before topics that were never announced', async () => {
  const { swarm, queries, running } = await setup()
  const first = swarm.join(topic(1), { restored: true })
  await settle()
  running()[0].end()
  await first.flushed()
  for (let i = 2; i <= 30; i += 1) swarm.join(topic(i), { restored: true })
  first.refresh()
  await settle()
  const limit = running().length
  running()[0].end()
  await settle()
  assert.equal(queries[limit + 1].name, 1)
})

it('renews a priority topic at once', async () => {
  const { swarm, queries, running } = await setup()
  mock.timers.enable({ apis: ['Date'], now: Date.now() })
  cleanups.push(() => mock.timers.reset())
  const account = swarm.join(topic(200), { priority: true })
  await settle()
  running()[0].end()
  await account.flushed()
  for (let i = 1; i <= 30; i += 1) swarm.join(topic(i), { restored: true })
  await settle()
  mock.timers.tick(10 * 60_000)
  account.refresh()
  await settle()
  assert.equal(queries.at(-1).name, 200)
})

it('with many topics, renews at the nodes found before', async () => {
  const { swarm, queries, finishAll } = await setup()
  mock.timers.enable({ apis: ['Date'], now: Date.now() })
  cleanups.push(() => mock.timers.reset())
  const sessions = []
  for (let i = 1; i <= 110; i += 1) {
    sessions.push(swarm.join(topic(i), { restored: true }))
  }
  await settle()
  await finishAll()
  const renew = async () => {
    mock.timers.tick(10 * 60_000)
    const before = queries.length
    sessions[0].refresh()
    await settle()
    return { query: queries[before], before }
  }

  for (let i = 0; i < 5; i += 1) {
    const { query } = await renew()
    assert.equal(query.options.onlyClosestNodes, true)
    await finishAll()
  }
  // Now and then it searches, in case closer nodes came up.
  const { query: search } = await renew()
  assert.equal(search.options.onlyClosestNodes, undefined)
  await finishAll()

  // Most of the nodes are gone: it searches again right away.
  const { query, before } = await renew()
  query.closestNodes = query.closestNodes.slice(0, 5)
  query.end()
  await settle()
  assert.equal(queries[before + 1].name, 1)
  assert.equal(queries[before + 1].options.onlyClosestNodes, undefined)
})

it('with many topics, skips a re-lookup right after an announce', async () => {
  const { swarm, queries, running, finishAll } = await setup()
  const first = swarm.join(topic(1), { restored: true })
  await settle()
  running()[0].end()
  await first.flushed()
  for (let i = 2; i <= 110; i += 1) swarm.join(topic(i), { restored: true })
  await settle()
  await first.refresh()
  await finishAll()
  assert.equal(queries.filter(query => query.name === 1).length, 1)
  assert.ok(swarm.status(topic(1))._timer)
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
