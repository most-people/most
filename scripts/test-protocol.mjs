// Protocol regression: CID, publish, download, link parsing and P2P pull.
// Runs only the named tests below, and fails when a name matches no passing
// test, so a renamed or deleted test cannot silently drop out of the run.
import { run } from 'node:test'
import { spec } from 'node:test/reporters'
import { availableParallelism } from 'node:os'

const FILES = [
  'server/tests/unit/cid.test.js',
  'server/tests/unit/unixfsEncoding.test.js',
  'server/tests/unit/unixfsPatch.test.js',
  'server/tests/integration/cid.test.js',
  'server/tests/integration/engine.test.js',
]

const REQUIRED_TESTS = [
  'extracts CID and filename',
  'matches golden CID samples',
  'encodes unsigned file sizes',
  'patches the importer runtime',
  'publishes a file from Buffer',
  'lists published files',
  'pulls through local seed nodes',
  'fails within timeout when a connected topic peer has no content',
  'relays text messages bidirectionally across a three-node line',
]

const escapeRegExp = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const patterns = REQUIRED_TESTS.map(name => new RegExp(escapeRegExp(name)))
const passed = new Set()
let failed = false

const stream = run({
  files: FILES,
  testNamePatterns: patterns,
  concurrency: Math.max(availableParallelism() - 1, 1),
})

stream.on('test:pass', ({ name, skip, todo }) => {
  if (skip || todo) return
  REQUIRED_TESTS.forEach((required, i) => {
    if (patterns[i].test(name)) passed.add(required)
  })
})
stream.on('test:fail', () => {
  failed = true
})
stream.on('end', () => {
  const missing = REQUIRED_TESTS.filter(name => !passed.has(name))
  if (missing.length > 0) {
    console.error('\nProtocol tests matched by no passing test:')
    for (const name of missing) console.error(`  - ${name}`)
    console.error('Rename it here too if the test was renamed.')
  }
  if (failed || missing.length > 0) process.exitCode = 1
})

stream.compose(spec).pipe(process.stdout)
