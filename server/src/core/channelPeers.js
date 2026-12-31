const nodeKey = peer => Array.from(peer.remotePublicKey).join()

/**
 * Members' nodes of a channel that are connected now. Messages replicate over
 * the file swarm; hellos and presence use the chat swarm, which takes longer to
 * come back after a network change. Either connection counts. A node has a
 * different key on each swarm, so the larger number is taken rather than the
 * sum, which would count a node connected on both twice.
 *
 * @param {number} chatPeers nodes that said hello for the channel
 * @param {Iterable<{ peers?: Array<{ remotePublicKey: Uint8Array }> }>} cores
 *   the channel's writer cores
 * @returns {number}
 */
export function countChannelPeers(chatPeers, cores) {
  const nodes = new Set()
  for (const core of cores) {
    for (const peer of core.peers || []) {
      nodes.add(nodeKey(peer))
    }
  }
  return Math.max(chatPeers, nodes.size)
}

/**
 * How many other nodes hold the entry at `index` of this node's writer core.
 * Counts only what peers have confirmed over replication, never a mere
 * connection. `seen` keeps the nodes found by earlier calls for the same entry,
 * so one that goes offline still counts; the core itself remembers across
 * restarts only that some node had it.
 *
 * @param {{ remoteContiguousLength: number, peers?: Array<{ remotePublicKey: Uint8Array, remoteContiguousLength: number }> }} core
 * @param {number} index
 * @param {Set<string>} seen
 * @returns {number}
 */
export function countNodesWithEntry(core, index, seen) {
  for (const peer of core.peers || []) {
    if (peer.remoteContiguousLength > index) seen.add(nodeKey(peer))
  }
  return Math.max(seen.size, core.remoteContiguousLength > index ? 1 : 0)
}
