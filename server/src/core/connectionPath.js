// Per-connection path recorded by the HyperDHT runtime patch
// (scripts/patch-hyperdht-runtime.mjs, docs/connection-path-design.md).
// Each end records its own view, so the two ends of one connection may differ.
// Shared by the desktop engine and the mobile core. The mobile build installs
// only app/node_modules, so this file imports no packages.

export const CONNECTION_PATHS = ['open', 'lan', 'holepunch', 'direct', 'relay']

export function connectionPath(conn) {
  return CONNECTION_PATHS.includes(conn?.mostPath) ? conn.mostPath : 'unknown'
}

export function countConnectionPaths(connections) {
  const counts = Object.fromEntries(
    [...CONNECTION_PATHS, 'unknown'].map(path => [path, 0])
  )
  for (const conn of connections) counts[connectionPath(conn)] += 1
  return counts
}

// Logs the path a connection starts on and every later change
// (relay → holepunch). Only the remote key prefix is logged, never addresses.
export function logConnectionPath(conn, label, log = console.log) {
  const peer = conn.remotePublicKey
    ? Array.from(conn.remotePublicKey.subarray(0, 4), byte =>
        byte.toString(16).padStart(2, '0')
      ).join('')
    : '?'
  log(`[MostBox] ${label} peer ${peer} connected via ${connectionPath(conn)}`)
  conn.on('most-path', ({ path, from }) => {
    if (from) log(`[MostBox] ${label} peer ${peer} path ${from} -> ${path}`)
  })
}
