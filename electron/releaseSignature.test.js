import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  publicKeyHex,
  signManifest,
  verifyManifestSignature,
} from './releaseSignature.js'
import { getReleaseSignatureUrl, parseSignedManifest } from './updateChecker.js'

const SCRIPT = fileURLToPath(
  new URL('../scripts/release-signing.mjs', import.meta.url)
)
const manifestBytes = Buffer.from(
  JSON.stringify({ version: '9.9.9', assets: [] }, null, 2) + '\n'
)

describe('release manifest signature', () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519')
  const key = publicKeyHex(publicKey)
  const other = publicKeyHex(crypto.generateKeyPairSync('ed25519').publicKey)
  const signature = signManifest(manifestBytes, privateKey)

  it('accepts the exact bytes under any configured key', () => {
    assert.equal(verifyManifestSignature(manifestBytes, signature, [key]), true)
    assert.equal(
      verifyManifestSignature(manifestBytes, `${signature}\n`, [other, key]),
      true
    )
  })

  it('rejects changed bytes, other keys, malformed signatures and no keys', () => {
    const changed = Buffer.from(
      manifestBytes.toString().replace('9.9.9', '9.9.8')
    )
    assert.equal(verifyManifestSignature(changed, signature, [key]), false)
    // Re-serialising the same JSON is a different byte string.
    const compact = Buffer.from(JSON.stringify(JSON.parse(manifestBytes)))
    assert.equal(verifyManifestSignature(compact, signature, [key]), false)
    assert.equal(
      verifyManifestSignature(manifestBytes, signature, [other]),
      false
    )
    assert.equal(verifyManifestSignature(manifestBytes, 'zz', [key]), false)
    assert.equal(verifyManifestSignature(manifestBytes, signature, []), false)
    assert.equal(
      verifyManifestSignature(manifestBytes, signature, ['not-a-key']),
      false
    )
  })

  it('parses the manifest only after verification', () => {
    assert.deepEqual(parseSignedManifest(manifestBytes, signature, [key]), {
      version: '9.9.9',
      assets: [],
    })
    assert.equal(parseSignedManifest(manifestBytes, signature, [other]), null)
    // The shipped key list decides by default; an unknown signer never passes.
    assert.equal(parseSignedManifest(manifestBytes, signature), null)
    assert.equal(
      getReleaseSignatureUrl('https://download.example/releases/latest.json'),
      'https://download.example/releases/latest.json.sig'
    )
  })

  it('signs and verifies with the release signing script', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'most-release-sign-'))
    try {
      const keyPath = path.join(dir, 'release-key.pem')
      const manifestPath = path.join(dir, 'latest.json')
      fs.writeFileSync(manifestPath, manifestBytes)
      const pub = execFileSync(process.execPath, [
        SCRIPT,
        'keygen',
        '--out',
        keyPath,
      ])
        .toString()
        .trim()
      assert.match(pub, /^[0-9a-f]{64}$/)
      // keygen never overwrites an existing private key.
      assert.throws(() =>
        execFileSync(process.execPath, [SCRIPT, 'keygen', '--out', keyPath], {
          stdio: 'ignore',
        })
      )
      const sig = execFileSync(process.execPath, [
        SCRIPT,
        'sign',
        '--manifest',
        manifestPath,
        '--key',
        keyPath,
      ])
        .toString()
        .trim()
      assert.equal(fs.readFileSync(`${manifestPath}.sig`, 'utf8').trim(), sig)
      const verify = extra =>
        execFileSync(process.execPath, [
          SCRIPT,
          'verify',
          '--manifest',
          manifestPath,
          '--sig',
          `${manifestPath}.sig`,
          ...extra,
        ]).toString()
      assert.equal(verify(['--public-key', pub]).trim(), 'valid')
      assert.throws(() => verify(['--public-key', other]))
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})
