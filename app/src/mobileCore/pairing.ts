import type { PairingState } from './types'

/** Copy of the device pairing state (docs/protocol/v2/connection.md §4). */
export function clonePairing(
  pairing: PairingState | null | undefined
): PairingState | null {
  if (!pairing) return null
  return {
    localPublicKey: pairing.localPublicKey,
    session: pairing.session ? { ...pairing.session } : null,
    devices: pairing.devices.map(device => ({ ...device })),
    offers: pairing.offers.map(offer => ({ ...offer })),
  }
}

/** Short device label from its public key, e.g. 3F2A-91C0. */
export function pairDeviceLabel(publicKey: string) {
  const head = publicKey.slice(0, 8).toUpperCase()
  return head ? `${head.slice(0, 4)}-${head.slice(4)}` : '-'
}
