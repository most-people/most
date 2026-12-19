// Writer core key vectors (docs/protocol/v2/channel-keys.md §6.1).
//
//   node scripts/protocol-vectors/v2_writer_core.mjs docs/protocol/vectors/v2/writer-core.json
//
// Uses only the upstream hypercore library: the core key is the Hypercore
// manifest hash of a version 1 manifest with one Ed25519 signer, and the
// discovery key is derived from the core key. Writer public keys come from
// v2/channel.json, which is computed independently in Python.
import fs from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const Hypercore = require('hypercore')
const hypercorePackage = require('hypercore/package.json')
const channels = JSON.parse(
  fs.readFileSync(
    new URL('../../docs/protocol/vectors/v2/channel.json', import.meta.url),
    'utf8'
  )
).channels

const cases = []
for (const channel of channels) {
  for (const writer of channel.writers || []) {
    const publicKey = Buffer.from(writer.publicKey, 'hex')
    const coreKey = Hypercore.key({ version: 1, signers: [{ publicKey }] })
    cases.push({
      channelId: channel.channelId,
      generation: writer.generation,
      writerPublicKey: writer.publicKey,
      coreKey: coreKey.toString('hex'),
      discoveryKey: Hypercore.discoveryKey(coreKey).toString('hex'),
    })
  }
}

const output = {
  description:
    'Writer core keys (v2/channel-keys.md §6.1): coreKey is the Hypercore manifest hash of {version: 1, signers: [{publicKey}]} with upstream defaults (hash blake2b, quorum 1, signature ed25519, default hypercore namespace, no prologue); discoveryKey is Hypercore.discoveryKey(coreKey). Computed with upstream hypercore ' +
    hypercorePackage.version +
    '; writer public keys from v2/channel.json.',
  cases,
}
fs.writeFileSync(process.argv[2], JSON.stringify(output, null, 2) + '\n')
