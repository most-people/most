// A NAT that maps ports at random (usual on cellular) needs a random hole punch
// for every peer. HyperDHT starts one at a time, 20 s apart, and fails the
// other dials at once instead of queueing them. That holds back a phone that
// left Wi-Fi and redials all its peers, and a computer that several such phones
// dial at the same time (real 5G network, 2026-12-31, docs/validation-status.md).
export const RANDOM_PUNCH_INTERVAL = 1000
export const RANDOM_PUNCH_LIMIT = 3

/** HyperDHT has no option for how many random punches may run at once. */
export function allowRandomPunches(swarm) {
  if (swarm.dht) swarm.dht._randomPunchLimit = RANDOM_PUNCH_LIMIT
}
