// Connection path diagnostics (docs/connection-path-design.md, option B).
// HyperDHT decides internally how a connection is made and does not expose
// it. This patch only records that decision on the NoiseSecretStream as
// `stream.mostPath` and emits `stream.emit('most-path', { path, from })`
// when it is set or changes (relay → holepunch). Each end records its own
// view; the two ends may differ. Values: open (dialled an
// advertised address), lan (local address), holepunch (our puncher
// connected), direct (the peer reached us directly first; whether its side
// punched is unknown here), relay (blind relay). It changes no branch and no
// wire bytes.
import { readFile, writeFile } from 'node:fs/promises'
import { findPackageJSON } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

// Desktop and Bare (mobile) versions whose connect/server flow was reviewed.
// Revalidate the decision points before accepting another release.
export const SUPPORTED_HYPERDHT_VERSIONS = ['6.37.0']

const MARK_FUNCTION =
  '\n// MostBox: connection path diagnostics (scripts/patch-hyperdht-runtime.mjs)\n' +
  'function mostMarkPath(stream, path) {\n' +
  '  if (!stream || stream.mostPath === path) return\n' +
  '  const from = stream.mostPath || null\n' +
  '  stream.mostPath = path\n' +
  "  stream.emit('most-path', { path, from })\n" +
  '}\n'

const CONNECT_REPLACEMENTS = [
  // Client dials the peer's advertised address (peer is open).
  [
    '      c.dht.stats.punches.open++\n' +
      '      c.onsocket(socket, addr.port, addr.host)\n',
    '      c.dht.stats.punches.open++\n' +
      "      c.mostPathHint = 'open'\n" +
      '      c.onsocket(socket, addr.port, addr.host)\n',
  ],
  // Client, LAN branch: the LAN shortcut races the hole punch and only the
  // winner reaches onsocket, so the hint is set where the LAN ping succeeded.
  [
    '        if (isDone(c)) return\n' +
      '        c.onsocket(socket, addr.port, addr.host)\n',
    '        if (isDone(c)) return\n' +
      "        c.mostPathHint = 'lan'\n" +
      '        c.onsocket(socket, addr.port, addr.host)\n',
  ],
  // Client, our hole punch succeeded.
  [
    '  c.puncher.onconnect = c.onsocket\n',
    '  c.puncher.onconnect = (socket, port, host) => {\n' +
      "    c.mostPathHint = 'holepunch'\n" +
      '    c.onsocket(socket, port, host)\n' +
      '  }\n',
  ],
  // Client, the handshake went straight to the peer (not via a DHT node).
  [
    '  if (!relayed) {\n' +
      '    c.onsocket(socket || c.dht.socket, address.port, address.host)\n',
    '  if (!relayed) {\n' +
      "    c.mostPathHint = 'open'\n" +
      '    c.onsocket(socket || c.dht.socket, address.port, address.host)\n',
  ],
  // Client, every direct socket goes through onsocket; without a hint the
  // peer reached us directly first (`direct`). Marked before the stream
  // starts, so the path is set when Hyperswarm emits the connection.
  [
    '    if (c.rawStream === null) return // Already hole punched\n\n' +
      '    if (c.rawStream.connected) {\n',
    '    if (c.rawStream === null) return // Already hole punched\n\n' +
      "    mostMarkPath(c.encryptedSocket, c.mostPathHint || 'direct')\n\n" +
      '    if (c.rawStream.connected) {\n',
  ],
  // Client, relay paired before any direct socket.
  [
    '      .connect(socket, remoteId, remotePort, remoteHost)\n\n' +
      '    c.encryptedSocket.start(c.rawStream, { handshake: hs })\n',
    '      .connect(socket, remoteId, remotePort, remoteHost)\n\n' +
      "    mostMarkPath(c.encryptedSocket, 'relay')\n" +
      '    c.encryptedSocket.start(c.rawStream, { handshake: hs })\n',
  ],
]

const SERVER_REPLACEMENTS = [
  // Server, upgrade of a relayed stream to a direct socket.
  [
    '          confirmDirectUpgrade(hs, rawStream, remoteChanging)\n' +
      '        } else {\n',
    '          confirmDirectUpgrade(hs, rawStream, remoteChanging)\n' +
      "          mostMarkPath(hs.encryptedSocket, hs.mostPathHint || 'direct')\n" +
      '        } else {\n',
  ],
  // Server, first direct socket.
  [
    '            keepAlive: this.dht.connectionKeepAlive\n' +
      '          })\n\n' +
      '          this.onconnection(hs.encryptedSocket)\n',
    '            keepAlive: this.dht.connectionKeepAlive\n' +
      '          })\n' +
      "          mostMarkPath(hs.encryptedSocket, hs.mostPathHint || 'direct')\n\n" +
      '          this.onconnection(hs.encryptedSocket)\n',
  ],
  // Server dials the client's address (client is open or connected directly).
  [
    '      this.dht.stats.punches.open++\n' +
      '      hs.onsocket(sock, clientAddress.port, clientAddress.host)\n',
    '      this.dht.stats.punches.open++\n' +
      "      hs.mostPathHint = 'open'\n" +
      '      hs.onsocket(sock, clientAddress.port, clientAddress.host)\n',
  ],
  // Server, LAN branch: the client will connect to our local address.
  [
    '        if (addr) {\n' + '          hs.lanPending = true\n',
    '        if (addr) {\n' +
      '          hs.lanPending = true\n' +
      "          hs.mostPathHint = 'lan'\n",
  ],
  // Server is publicly reachable; the client connects to that address.
  [
    '    if (ourRemoteAddr || this._neverPunch) {\n',
    '    if (ourRemoteAddr || this._neverPunch) {\n' +
      "      if (ourRemoteAddr) hs.mostPathHint = 'open'\n",
  ],
  // Server, our hole punch succeeded. The puncher is also set up for the LAN
  // prepunch; if the punch wins it replaces the LAN hint.
  [
    '  hs.puncher.onconnect = hs.onsocket\n',
    '  hs.puncher.onconnect = (socket, port, host) => {\n' +
      "    hs.mostPathHint = 'holepunch'\n" +
      '    hs.onsocket(socket, port, host)\n' +
      '  }\n',
  ],
  // Server, relay paired.
  [
    '          keepAlive: this.dht.connectionKeepAlive\n' +
      '        })\n\n' +
      '        this.onconnection(hs.encryptedSocket)\n',
    '          keepAlive: this.dht.connectionKeepAlive\n' +
      '        })\n' +
      "        mostMarkPath(hs.encryptedSocket, 'relay')\n\n" +
      '        this.onconnection(hs.encryptedSocket)\n',
  ],
]

function applyReplacements(source, replacements, name, version) {
  if (source.includes('function mostMarkPath(')) return source
  let patched = source
  for (const [before, after] of replacements) {
    if (patched.split(before).length !== 2) {
      throw new Error(`Unexpected HyperDHT ${version} ${name} source`)
    }
    patched = patched.replace(before, after)
  }
  return patched + MARK_FUNCTION
}

export function patchHyperdhtSources({ connect, server }, version) {
  if (!SUPPORTED_HYPERDHT_VERSIONS.includes(version)) {
    throw new Error(
      `Revalidate the connection path patch for HyperDHT ${version}`
    )
  }
  return {
    connect: applyReplacements(
      connect,
      CONNECT_REPLACEMENTS,
      'connect.js',
      version
    ),
    server: applyReplacements(
      server,
      SERVER_REPLACEMENTS,
      'server.js',
      version
    ),
  }
}

async function main() {
  const packagePath = findPackageJSON(
    'hyperdht',
    pathToFileURL(join(process.cwd(), 'package.json'))
  )
  const { version } = JSON.parse(await readFile(packagePath, 'utf8'))
  const paths = {
    connect: join(dirname(packagePath), 'lib', 'connect.js'),
    server: join(dirname(packagePath), 'lib', 'server.js'),
  }
  const sources = {
    connect: await readFile(paths.connect, 'utf8'),
    server: await readFile(paths.server, 'utf8'),
  }
  // Both files are checked before either is written.
  const patched = patchHyperdhtSources(sources, version)
  for (const name of ['connect', 'server']) {
    if (patched[name] !== sources[name]) {
      await writeFile(paths[name], patched[name])
    }
  }
  console.log(`Connection path patch applied (HyperDHT ${version}).`)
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
    console.warn(`Connection path patch skipped: ${err.message}`)
    return
  }
  throw err
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main().catch(failOrWarn)
}
