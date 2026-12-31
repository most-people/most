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
      nodes.add(Array.from(peer.remotePublicKey).join())
    }
  }
  return Math.max(chatPeers, nodes.size)
}
