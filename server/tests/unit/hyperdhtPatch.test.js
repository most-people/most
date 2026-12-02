import { it } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import fs from 'node:fs/promises'
import path from 'node:path'
import { createRequire, findPackageJSON } from 'node:module'
import {
  SUPPORTED_HYPERDHT_VERSIONS,
  patchHyperdhtSources,
} from '../../../scripts/patch-hyperdht-runtime.mjs'

const require = createRequire(import.meta.url)

async function installed() {
  const packagePath = findPackageJSON(
    'hyperdht',
    path.dirname(require.resolve('hyperswarm')) + '/'
  )
  const { version } = JSON.parse(await fs.readFile(packagePath, 'utf8'))
  const lib = path.join(path.dirname(packagePath), 'lib')
  return {
    version,
    connect: await fs.readFile(path.join(lib, 'connect.js'), 'utf8'),
    server: await fs.readFile(path.join(lib, 'server.js'), 'utf8'),
  }
}

it('the installed HyperDHT carries the connection path patch', async () => {
  const { version, connect, server } = await installed()
  assert.ok(SUPPORTED_HYPERDHT_VERSIONS.includes(version))
  for (const source of [connect, server]) {
    assert.match(source, /function mostMarkPath\(/)
  }
  assert.equal(
    (connect.match(/mostMarkPath\(c\.encryptedSocket/g) || []).length,
    2
  )
  assert.equal(
    (server.match(/mostMarkPath\(hs\.encryptedSocket/g) || []).length,
    3
  )
  // Idempotent: a patched runtime is left as is.
  assert.deepEqual(patchHyperdhtSources({ connect, server }, version), {
    connect,
    server,
  })
})

it('requires revalidation when the HyperDHT version changes', () => {
  assert.throws(
    () => patchHyperdhtSources({ connect: '', server: '' }, '6.99.0'),
    /Revalidate/
  )
})

it('rejects an unexpected source instead of patching part of it', () => {
  assert.throws(
    () =>
      patchHyperdhtSources(
        { connect: '  c.puncher.onconnect = c.onsocket\n', server: '' },
        SUPPORTED_HYPERDHT_VERSIONS[0]
      ),
    /Unexpected HyperDHT/
  )
})

it('marks a path once and reports changes', async () => {
  const { connect } = await installed()
  const source = connect.slice(connect.indexOf('function mostMarkPath('))
  const mostMarkPath = new Function(`${source}\nreturn mostMarkPath`)()
  const stream = new EventEmitter()
  const events = []
  stream.on('most-path', e => events.push(e))
  mostMarkPath(stream, 'relay')
  mostMarkPath(stream, 'relay')
  mostMarkPath(stream, 'holepunch')
  assert.equal(stream.mostPath, 'holepunch')
  assert.deepEqual(events, [
    { path: 'relay', from: null },
    { path: 'holepunch', from: 'relay' },
  ])
})
