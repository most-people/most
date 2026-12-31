import { it } from 'node:test'
import assert from 'node:assert/strict'
import { countChannelPeers } from '../../src/core/channelPeerCount.js'

const core = (...keys) => ({
  peers: keys.map(key => ({ remotePublicKey: Buffer.alloc(32, key) })),
})

it('counts nodes connected on either swarm once', () => {
  assert.equal(countChannelPeers(0, []), 0)
  assert.equal(countChannelPeers(0, [{}]), 0)
  assert.equal(countChannelPeers(2, []), 2)
  assert.equal(countChannelPeers(0, [core(1)]), 1)
  assert.equal(countChannelPeers(1, [core(1)]), 1)
  assert.equal(countChannelPeers(1, [core(1, 2), core(2, 3), core()]), 3)
})
