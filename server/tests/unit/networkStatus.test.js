import { describe, it } from 'node:test'
import assert from 'node:assert'
import { isDhtOnline } from '../../src/core/networkStatus.js'

const dht = (online, bootstrapped, nodes) => ({
  online,
  bootstrapped,
  toArray: ({ limit }) => nodes.slice(0, limit),
})

describe('isDhtOnline', () => {
  it('is offline once the bootstrap ends without finding any node', () => {
    assert.equal(isDhtOnline(dht(true, false, [])), true)
    assert.equal(isDhtOnline(dht(true, true, [])), false)
    assert.equal(isDhtOnline(dht(true, true, [{}])), true)
  })

  it('follows the DHT when it reports being offline', () => {
    assert.equal(isDhtOnline(dht(false, true, [{}])), false)
  })

  it('does not guess without a DHT', () => {
    assert.equal(isDhtOnline(undefined), true)
    assert.equal(isDhtOnline({ online: true }), true)
  })
})
