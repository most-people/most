import { readFile, writeFile } from 'node:fs/promises'
import { findPackageJSON } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export function patchHyperswarmSource(source, version) {
  // These are the desktop and Bare versions covered by the queue regression.
  // Revalidate internal state transitions before accepting another release.
  if (!['4.17.0', '4.17.2'].includes(version)) {
    throw new Error(
      `Revalidate the discovery retry patch for Hyperswarm ${version}`
    )
  }

  const replacements = [
    [
      '    const conn = this.dht.connect(peerInfo.publicKey, {',
      '    peerInfo.tried = true\n    const conn = this.dht.connect(peerInfo.publicKey, {',
    ],
    [
      '    if (!peerInfo.prioritized || peerInfo.server) peerInfo._reset()',
      '    // MostBox: rediscovery updates addresses, not retry state.\n' +
        '    if (peerInfo.waiting || peerInfo.queued) return',
    ],
    [
      '    this._queue = spq()\n  }\n\n  async resume(',
      '    this._queue = spq()\n' +
        '    // Both pending containers were discarded; allow discovery to requeue.\n' +
        '    for (const peerInfo of this.peers.values()) {\n' +
        '      peerInfo.queued = false\n' +
        '      peerInfo.waiting = false\n' +
        '    }\n' +
        '  }\n\n  async resume(',
    ],
    // A dial to a peer that moved to cellular can hang for 20 s. Upstream, the
    // side with the larger key refuses that peer's own connection meanwhile
    // (real 5G network, 2026-12-31, docs/validation-status.md).
    [
      '      if (keepNew === false) {\n        existing.sendKeepAlive()',
      '      if (keepNew === false) {\n' +
        '        // MostBox: an open connection beats a dial that stays pending.\n' +
        '        if (!this.connections.has(existing)) {\n' +
        '          this._holdServerConnection(existing, conn)\n' +
        '          return\n' +
        '        }\n' +
        '        existing.sendKeepAlive()',
    ],
    [
      '  // Called when the DHT receives a new server connection.\n',
      '  // MostBox: when both sides dial at once, each would drop its own dial for\n' +
        '  // the other and lose both. So give our dial a moment to open first.\n' +
        '  _holdServerConnection(existing, conn) {\n' +
        '    if (existing.heldConnection) {\n' +
        '      existing.heldConnection.destroy(new Error(ERR_DUPLICATE))\n' +
        '    }\n' +
        '    existing.heldConnection = conn\n' +
        "    existing.on('error', noop)\n" +
        '    this._handleServerConnectionSwap(existing, conn)\n' +
        '    const timer = setTimeout(() => {\n' +
        '      existing.destroy(new Error(ERR_DUPLICATE))\n' +
        '    }, 1000)\n' +
        '    const stop = () => clearTimeout(timer)\n' +
        "    conn.on('close', stop)\n" +
        "    existing.on('close', stop)\n" +
        "    existing.on('open', () => {\n" +
        '      stop()\n' +
        '      conn.destroy(new Error(ERR_DUPLICATE))\n' +
        '    })\n' +
        '  }\n\n' +
        '  // Called when the DHT receives a new server connection.\n',
    ],
  ]
  let patched = source
  for (const [before, after] of replacements) {
    if (patched.includes(after)) continue
    if (patched.split(before).length !== 2) {
      throw new Error(`Unexpected Hyperswarm ${version} discovery retry source`)
    }
    patched = patched.replace(before, after)
  }
  return patched
}

async function main() {
  const packagePath = findPackageJSON(
    'hyperswarm',
    pathToFileURL(join(process.cwd(), 'package.json'))
  )
  const { version } = JSON.parse(await readFile(packagePath, 'utf8'))
  const sourcePath = join(dirname(packagePath), 'index.js')
  const source = await readFile(sourcePath, 'utf8')
  const patched = patchHyperswarmSource(source, version)
  if (patched !== source) await writeFile(sourcePath, patched)
  console.log(`Discovery retry patch applied (Hyperswarm ${version}).`)
}

// In this repository an unchecked version fails the install, so an upgrade
// is revalidated first. Installed as a dependency (npx most-box), the
// lockfile and overrides do not apply: warn and run unpatched instead of
// failing the whole install.
function failOrWarn(err) {
  if (
    fileURLToPath(import.meta.url)
      .split(/[\\/]/)
      .includes('node_modules')
  ) {
    console.warn(`Discovery retry patch skipped: ${err.message}`)
    return
  }
  throw err
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main().catch(failOrWarn)
}
