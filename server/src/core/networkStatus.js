/**
 * Whether the node can reach the DHT. `dht.online` starts as true and is only
 * reviewed after enough requests, so a device that never had a network keeps
 * it. A finished bootstrap that knows no other node means the same thing.
 * Shared by the desktop engine and the mobile core: no package imports.
 */
export function isDhtOnline(dht) {
  if (!dht) return true
  if (dht.online === false) return false
  if (!dht.bootstrapped || typeof dht.toArray !== 'function') return true
  return dht.toArray({ limit: 1 }).length > 0
}
