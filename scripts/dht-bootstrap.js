// A self-run HyperDHT bootstrap for MostBox nodes that should not depend on
// the upstream bootstrap. One bootstrap node alone is not enough: a DHT made
// of it and a few NAT'd nodes cannot tell those nodes their public address
// or carry announces and holepunch messages, so discovery fails. This runs
// the bootstrap node plus --nodes persistent DHT nodes on the same public
// host; all ports must accept inbound UDP.
//
//   node scripts/dht-bootstrap.js --host 203.0.113.1 [--port 49800] \
//     [--nodes 8] [--first-node-port 49790]
//
// Nodes then set node.bootstrap = ["203.0.113.1:49800"] (desktop/daemon
// config.json, Web admin, or the app's diagnostics). --host is the public
// IPv4 address the other nodes reach this host at.
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const DHT = createRequire(require.resolve('hyperswarm'))('hyperdht')

function args() {
  const out = {}
  const argv = process.argv.slice(2)
  for (let i = 0; i < argv.length; i += 2) out[argv[i].slice(2)] = argv[i + 1]
  return out
}

const options = args()
const host = options.host
if (!host) {
  console.error('--host <public IPv4> is required')
  process.exit(1)
}
const port = Number(options.port || 49800)
const nodeCount = Number(options.nodes ?? 8)
const firstNodePort = Number(options['first-node-port'] || 49790)

const bootstrap = DHT.bootstrapper(port, host)
await bootstrap.ready()
const nodes = []
for (let i = 0; i < nodeCount; i += 1) {
  const node = new DHT({
    port: firstNodePort + i,
    anyPort: false,
    ephemeral: false,
    firewalled: false,
    bootstrap: [`${host}:${port}`],
  })
  await node.ready()
  nodes.push(node)
}
console.log(
  JSON.stringify({
    bootstrap: `${host}:${port}`,
    nodes: nodes.map(node => node.address().port),
  })
)

setInterval(() => {
  console.log(
    JSON.stringify({
      time: new Date().toISOString(),
      routingTable: bootstrap.toArray().length,
    })
  )
}, 600000).unref()

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => {
    await Promise.allSettled([bootstrap, ...nodes].map(node => node.destroy()))
    process.exit(0)
  })
}
