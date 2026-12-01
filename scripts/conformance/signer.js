// The conformance tool's own chat identity: a random secp256k1 account with
// one dc1 device (docs/protocol/v2/signatures.md §4–5).
import { randomUUID } from 'node:crypto'
import { Wallet } from 'ethers'
import { signBody } from '../../server/src/core/chatSignaturesV2.js'
import {
  createDeviceKey,
  issueDeviceCertWithSigner,
} from '../../server/src/utils/auth.js'

export async function createSigner() {
  const wallet = Wallet.createRandom()
  const key = createDeviceKey()
  const cert = await issueDeviceCertWithSigner(wallet, key.publicKey)
  const address = wallet.address.toLowerCase()
  return {
    address,
    /** A client-signed message envelope for the channel's public ID. */
    message(channelId, content) {
      const body = {
        channelId,
        author: address,
        id: randomUUID(),
        createdAt: Date.now(),
        kind: 'message',
        content,
      }
      return {
        body,
        device: key.publicKey,
        cert,
        sig: signBody(body, key.secretKey),
      }
    },
  }
}
