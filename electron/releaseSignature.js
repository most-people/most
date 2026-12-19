// Detached Ed25519 signature over the exact bytes of the release manifest
// (latest.json). The signature file (latest.json.sig) holds the 64-byte
// signature in hex. The private key stays with the release signer; clients
// embed the public keys (electron/releaseKeys.js). See docs/release-signing.md.
import crypto from 'node:crypto'

// DER prefix of an Ed25519 SubjectPublicKeyInfo; the raw 32-byte key follows.
const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex')

const HEX_KEY = /^[0-9a-f]{64}$/
const HEX_SIGNATURE = /^[0-9a-f]{128}$/

export function publicKeyFromHex(hex) {
  if (!HEX_KEY.test(hex)) throw new Error('Invalid Ed25519 public key')
  return crypto.createPublicKey({
    key: Buffer.concat([ED25519_SPKI_PREFIX, Buffer.from(hex, 'hex')]),
    format: 'der',
    type: 'spki',
  })
}

export function publicKeyHex(key) {
  const publicKey = key.type === 'public' ? key : crypto.createPublicKey(key)
  const der = publicKey.export({ format: 'der', type: 'spki' })
  return der.subarray(ED25519_SPKI_PREFIX.length).toString('hex')
}

export function signManifest(manifestBytes, privateKey) {
  return crypto.sign(null, manifestBytes, privateKey).toString('hex')
}

// True when the signature is valid under any of the given public keys.
export function verifyManifestSignature(manifestBytes, signature, publicKeys) {
  const sig = String(signature || '')
    .trim()
    .toLowerCase()
  if (!HEX_SIGNATURE.test(sig)) return false
  return publicKeys.some(hex => {
    try {
      return crypto.verify(
        null,
        manifestBytes,
        publicKeyFromHex(hex),
        Buffer.from(sig, 'hex')
      )
    } catch {
      return false
    }
  })
}
