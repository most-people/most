import { it } from 'node:test'
import assert from 'node:assert/strict'
import {
  countChannelPeers,
  countNodesWithEntry,
} from '../../src/core/channelPeers.js'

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

it('counts only nodes that confirmed the entry, also once offline', () => {
  const peer = (key, length) => ({
    remotePublicKey: Buffer.alloc(32, key),
    remoteContiguousLength: length,
  })
  const seen = new Set()
  const writer = { remoteContiguousLength: 0, peers: [peer(1, 2), peer(2, 0)] }
  assert.equal(countNodesWithEntry(writer, 2, seen), 0)
  writer.peers = [peer(1, 3), peer(2, 3)]
  assert.equal(countNodesWithEntry(writer, 2, seen), 2)
  writer.peers = []
  assert.equal(countNodesWithEntry(writer, 2, seen), 2)
  // After a restart only the core's own record is left.
  writer.remoteContiguousLength = 3
  assert.equal(countNodesWithEntry(writer, 2, new Set()), 1)
  assert.equal(countNodesWithEntry(writer, 3, new Set()), 0)
})
