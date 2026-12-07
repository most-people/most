// Seeds of the two long-lived swarm key pairs (docs/protocol/v2/connection.md
// §2). Both derive from the node's persistent secret, so a restart reuses the
// same public keys: peers can redial a known node and a restart leaves no dead
// announcements behind (2026-12-07, real phone). Shared by the desktop engine
// and the mobile core, so this file imports no packages.
import { KDF } from './protocolV2.js'

/** File swarm: the node secret itself (desktop since v2, mobile since 12-07). */
export function fileSwarmSeed(nodeSecret) {
  return nodeSecret
}

/** Chat swarm: a subkey, so the two swarms never share a public key. */
export function chatSwarmSeed(nodeSecret) {
  return KDF(nodeSecret, 'swarm/chat')
}
