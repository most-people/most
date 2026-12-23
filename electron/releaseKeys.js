// Ed25519 public keys (hex) whose signatures on the release manifest the
// desktop app accepts. The release signer generates the key pair with
// `node scripts/release-signing.mjs keygen` and adds the printed public key
// here. While the list is empty, update checks never report an update.
// A distributor who builds their own app replaces these with their own keys.
export const RELEASE_PUBLIC_KEYS = [
  '2d13bfd47b44742b5f72b948c6abe30d7278d00c4c9010fe4a50242771f3a759',
]
