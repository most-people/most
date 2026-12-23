// Signs the published release manifest offline and uploads the signature
// (docs/release-signing.md, "每次发版"). Run on the release signer's machine
// after the Release workflow has finished:
//
//   npm run release:sign -- --key <private-key.pem> [--tag vX.Y.Z]
//
// 1. downloads releases/latest.json and checks its version against the tag
//    and every asset's name and size against the GitHub Release;
// 2. signs the manifest's raw bytes with the local private key and checks
//    the signature against electron/releaseKeys.js;
// 3. uploads releases/latest.json.sig to R2 with wrangler (logged in to the
//    account that holds the bucket; set CLOUDFLARE_ACCOUNT_ID when the login
//    has several accounts);
// 4. reads the public signature back until it matches and verifies it.
//
// The private key never leaves this machine. --key falls back to
// MOSTBOX_RELEASE_KEY; --dry-run stops before the upload.
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { RELEASE_PUBLIC_KEYS } from '../electron/releaseKeys.js'
import {
  signManifest,
  verifyManifestSignature,
} from '../electron/releaseSignature.js'

const REPO = 'most-people/most'
const DEFAULT_BASE_URL = 'https://download.most.box'
const DEFAULT_BUCKET = 'most-box-releases'
const SIG_CONTENT_TYPE = 'text/plain; charset=utf-8'
const SIG_CACHE_CONTROL = 'public, max-age=60, stale-while-revalidate=300'
const PUBLIC_CHECK_ATTEMPTS = 12
const PUBLIC_CHECK_INTERVAL_MS = 15_000

/**
 * Problems that make the manifest unfit to sign: wrong version, an asset
 * missing from the GitHub Release or of another size. Empty when it is fine.
 */
export function checkManifestAgainstRelease(manifest, version, releaseAssets) {
  const problems = []
  if (manifest?.version !== version) {
    problems.push(
      `manifest version ${manifest?.version} is not ${version} (did the Release workflow finish?)`
    )
  }
  const assets = Array.isArray(manifest?.assets) ? manifest.assets : []
  if (assets.length === 0) problems.push('manifest lists no assets')
  const sizes = new Map(releaseAssets.map(asset => [asset.name, asset.size]))
  for (const asset of assets) {
    if (!sizes.has(asset.filename)) {
      problems.push(`${asset.filename} is not in the GitHub Release`)
    } else if (sizes.get(asset.filename) !== asset.size) {
      problems.push(
        `${asset.filename}: manifest size ${asset.size}, GitHub Release size ${sizes.get(asset.filename)}`
      )
    }
  }
  return problems
}

export function parseArgs(argv) {
  const args = { 'dry-run': false }
  for (let i = 0; i < argv.length; i++) {
    const name = argv[i]
    if (name === '--dry-run') {
      args['dry-run'] = true
      continue
    }
    if (!name.startsWith('--') || argv[i + 1] === undefined) {
      throw new Error(`Invalid argument near ${name}`)
    }
    args[name.slice(2)] = argv[++i]
  }
  return args
}

async function fetchBytes(url) {
  const response = await fetch(url, { cache: 'no-store' })
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`)
  return Buffer.from(await response.arrayBuffer())
}

function run(command, args, options = {}) {
  // npx and gh are .cmd shims on Windows, which spawn only through a shell.
  // Every argument here is ours (no quotes inside), so quoting is enough.
  const result =
    process.platform === 'win32'
      ? spawnSync([command, ...args.map(arg => `"${arg}"`)].join(' '), {
          encoding: 'utf8',
          shell: true,
          ...options,
        })
      : spawnSync(command, args, { encoding: 'utf8', ...options })
  if (result.error) throw result.error
  return result
}

async function releaseAssets(tag) {
  const gh = run('gh', [
    'release',
    'view',
    tag,
    '--repo',
    REPO,
    '--json',
    'assets',
  ])
  if (gh.status === 0) return JSON.parse(gh.stdout).assets
  // gh is missing or timed out: the public REST API needs no token.
  const response = await fetch(
    `https://api.github.com/repos/${REPO}/releases/tags/${tag}`,
    { headers: { accept: 'application/vnd.github+json' } }
  )
  if (!response.ok) {
    throw new Error(`GitHub Release ${tag}: HTTP ${response.status}`)
  }
  return (await response.json()).assets
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const packageJson = JSON.parse(
    fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')
  )
  const tag = args.tag || `v${packageJson.version}`
  const version = tag.replace(/^v/, '')
  const keyPath = args.key || process.env.MOSTBOX_RELEASE_KEY
  if (!keyPath) throw new Error('Missing --key or MOSTBOX_RELEASE_KEY')
  const baseUrl = (args['base-url'] || DEFAULT_BASE_URL).replace(/\/$/, '')
  const manifestUrl = `${baseUrl}/releases/latest.json`
  const bucket = args.bucket || DEFAULT_BUCKET

  const manifestBytes = await fetchBytes(manifestUrl)
  const manifest = JSON.parse(manifestBytes.toString('utf8'))
  const assets = await releaseAssets(tag)
  const problems = checkManifestAgainstRelease(manifest, version, assets)
  if (problems.length > 0) {
    throw new Error(`Not signing ${manifestUrl}:\n- ${problems.join('\n- ')}`)
  }
  console.log(
    `${manifestUrl}: ${version}, ${manifest.assets.length} assets match the GitHub Release`
  )

  const privateKey = crypto.createPrivateKey(fs.readFileSync(keyPath))
  const signature = signManifest(manifestBytes, privateKey)
  if (!verifyManifestSignature(manifestBytes, signature, RELEASE_PUBLIC_KEYS)) {
    throw new Error(
      'The key does not match any public key in electron/releaseKeys.js'
    )
  }
  console.log(`signature ${signature}`)
  if (args['dry-run']) return

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mostbox-release-sig-'))
  const sigFile = path.join(dir, 'latest.json.sig')
  try {
    fs.writeFileSync(sigFile, signature)
    const upload = run(
      'npx',
      [
        '--yes',
        'wrangler@4',
        'r2',
        'object',
        'put',
        `${bucket}/releases/latest.json.sig`,
        '--file',
        sigFile,
        '--content-type',
        SIG_CONTENT_TYPE,
        '--cache-control',
        SIG_CACHE_CONTROL,
        '--remote',
      ],
      { stdio: 'inherit' }
    )
    if (upload.status !== 0) throw new Error('wrangler upload failed')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }

  // The public copy may be cached for up to a minute.
  for (let attempt = 1; attempt <= PUBLIC_CHECK_ATTEMPTS; attempt++) {
    const published = (await fetchBytes(`${manifestUrl}.sig`).catch(() => ''))
      .toString()
      .trim()
    const current = await fetchBytes(manifestUrl)
    if (
      published === signature &&
      verifyManifestSignature(current, published, RELEASE_PUBLIC_KEYS)
    ) {
      console.log(`${manifestUrl}.sig: valid`)
      return
    }
    await new Promise(resolve => setTimeout(resolve, PUBLIC_CHECK_INTERVAL_MS))
  }
  throw new Error(`${manifestUrl}.sig did not become valid in time`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error.message)
    process.exit(1)
  })
}
