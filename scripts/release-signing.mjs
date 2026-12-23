// Release manifest signing (docs/release-signing.md).
//
//   node scripts/release-signing.mjs keygen --out <private-key.pem>
//   node scripts/release-signing.mjs sign --manifest latest.json --key <private-key.pem>
//   node scripts/release-signing.mjs verify --manifest latest.json --sig latest.json.sig
//
// keygen writes a PKCS#8 PEM private key (keep it offline) and prints the
// public key to add to electron/releaseKeys.js. sign prints the hex signature
// and writes <manifest>.sig. verify checks against electron/releaseKeys.js
// (or --public-key <hex>) and exits 1 on failure. --manifest and --sig also
// accept https:// URLs.
import crypto from 'node:crypto'
import fs from 'node:fs'
import { RELEASE_PUBLIC_KEYS } from '../electron/releaseKeys.js'
import {
  publicKeyHex,
  signManifest,
  verifyManifestSignature,
} from '../electron/releaseSignature.js'

function parseArgs(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i += 2) {
    if (!argv[i]?.startsWith('--') || argv[i + 1] === undefined) {
      throw new Error(`Invalid argument near ${argv[i] || '<end>'}`)
    }
    out[argv[i].slice(2)] = argv[i + 1]
  }
  return out
}

async function readBytes(source) {
  if (/^https:\/\//.test(source)) {
    const response = await fetch(source, { cache: 'no-store' })
    if (!response.ok) throw new Error(`${source}: HTTP ${response.status}`)
    return Buffer.from(await response.arrayBuffer())
  }
  return fs.readFileSync(source)
}

const [command, ...rest] = process.argv.slice(2)
const args = parseArgs(rest)

if (command === 'keygen') {
  if (!args.out) throw new Error('Missing --out')
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519')
  fs.writeFileSync(
    args.out,
    privateKey.export({ format: 'pem', type: 'pkcs8' }),
    { flag: 'wx', mode: 0o600 }
  )
  console.log(publicKeyHex(publicKey))
} else if (command === 'sign') {
  if (!args.manifest || !args.key)
    throw new Error('Missing --manifest or --key')
  const manifest = await readBytes(args.manifest)
  JSON.parse(manifest.toString('utf8'))
  const privateKey = crypto.createPrivateKey(fs.readFileSync(args.key))
  const signature = signManifest(manifest, privateKey)
  if (!/^https:\/\//.test(args.manifest)) {
    fs.writeFileSync(`${args.manifest}.sig`, `${signature}\n`)
  }
  console.log(signature)
} else if (command === 'verify') {
  if (!args.manifest || !args.sig)
    throw new Error('Missing --manifest or --sig')
  const manifest = await readBytes(args.manifest)
  const signature = /^[0-9a-fA-F]{128}$/.test(args.sig)
    ? args.sig
    : (await readBytes(args.sig)).toString('utf8')
  const keys = args['public-key'] ? [args['public-key']] : RELEASE_PUBLIC_KEYS
  if (keys.length === 0) {
    console.error('No release public keys configured')
    process.exit(1)
  }
  const ok = verifyManifestSignature(manifest, signature, keys)
  console.log(ok ? 'valid' : 'invalid')
  process.exit(ok ? 0 : 1)
} else {
  console.error('Usage: release-signing.mjs keygen|sign|verify ...')
  process.exit(2)
}
