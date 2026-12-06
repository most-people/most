import { test } from 'node:test'
import assert from 'node:assert/strict'
import { freshLookup } from '../../src/core/topicRefresh.js'

// Like Hyperswarm's PeerDiscovery: refresh() during a query returns it.
function fakeDiscovery() {
  const discovery = {
    queries: 0,
    current: null,
    finish: null,
    refresh() {
      if (this.current) return this.current
      this.queries += 1
      this.current = new Promise(resolve => {
        this.finish = () => {
          this.current = null
          resolve(true)
        }
      })
      return this.current
    },
  }
  return discovery
}

test('freshLookup starts a lookup after the one in flight', async () => {
  const discovery = fakeDiscovery()
  discovery.refresh()
  assert.equal(discovery.queries, 1)

  freshLookup(discovery)
  await Promise.resolve()
  assert.equal(discovery.queries, 1, 'joins the query in flight first')

  discovery.finish()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(discovery.queries, 2, 'then starts its own')
})

test('freshLookup ignores a missing discovery', () => {
  assert.doesNotThrow(() => freshLookup(undefined))
  assert.doesNotThrow(() => freshLookup({}))
})
