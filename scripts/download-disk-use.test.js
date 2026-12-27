// A downloaded file is kept once. Reading it from a seed stores the seed's
// blocks locally before the node writes its own verified copy; that first
// copy has to go, on desktop and mobile. Deleting a file gives its space back
// at once and leaves the other files alone. Local hyperdht testnet only.
import { it } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import Hyperswarm from 'hyperswarm'
import createTestnet from 'hyperdht/testnet.js'
import { MostBoxEngine } from '../server/src/index.js'
import { MobileP2PCore } from '../app/backend/mobile-core.mjs'

const FILE_BYTES = 40 * 1024 * 1024
const FILES = 4

function directoryBytes(directory) {
  return fs
    .readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .reduce(
      (total, entry) =>
        total + fs.statSync(path.join(entry.parentPath, entry.name)).size,
      0
    )
}

it(
  'stores a download once and frees it on delete',
  { timeout: 240000 },
  async t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-disk-use-'))
    const testnet = await createTestnet(3)
    const { bootstrap } = testnet
    const nodes = []
    t.after(async () => {
      await Promise.allSettled(nodes.map(node => node.stop()))
      await testnet.destroy()
      fs.rmSync(directory, { recursive: true, force: true })
    })
    const dataPath = name => path.join(directory, name)
    const startDesktop = async name => {
      const engine = new MostBoxEngine({ dataPath: dataPath(name), bootstrap })
      nodes.push(engine)
      await engine.start()
      return engine
    }

    const seed = await startDesktop('seed')
    const contents = []
    for (let index = 0; index < FILES; index++) {
      const content = crypto.randomBytes(FILE_BYTES)
      const { cid, link } = await seed.publishFile(content, `file-${index}.bin`)
      contents.push({ cid, link, content })
    }

    const desktop = await startDesktop('desktop')
    const mobile = new MobileP2PCore({
      storagePath: dataPath('mobile'),
      createSwarm: options => new Hyperswarm({ ...options, bootstrap }),
    })
    nodes.push(mobile)
    await mobile.start()

    const total = FILE_BYTES * FILES
    for (const { link } of contents) {
      await desktop.downloadFile(link, null, { timeout: 60000 })
      await mobile.downloadLink({ link, timeout: 60000 })
    }
    // The phone also keeps the file itself, so it can be opened.
    const files = directoryBytes(path.join(dataPath('mobile'), 'downloads'))
    assert.equal(files, total)
    const stored = {
      desktop: directoryBytes(dataPath('desktop')) / total,
      mobile: (directoryBytes(dataPath('mobile')) - files) / total,
    }
    t.diagnostic(`stored copies: ${JSON.stringify(stored)}`)
    assert.ok(stored.desktop < 1.5, `desktop stores ${stored.desktop} copies`)
    assert.ok(stored.mobile < 1.5, `mobile stores ${stored.mobile} copies`)

    for (const { cid, content } of contents) {
      const { buffer } = await desktop.readFileRaw(cid)
      assert.ok(buffer.equals(content))
    }

    const kept = contents.pop()
    for (const { cid } of contents) {
      await desktop.deletePublishedFile(cid)
      await mobile.deleteHolding({ cid })
    }
    const left = {
      desktop: directoryBytes(dataPath('desktop')) / FILE_BYTES,
      mobile: directoryBytes(dataPath('mobile')) / FILE_BYTES,
    }
    t.diagnostic(
      `left after deleting all but one file: ${JSON.stringify(left)}`
    )
    assert.ok(left.desktop < 2, `desktop still stores ${left.desktop} files`)
    // One more than desktop: the phone's own openable copy of the kept file.
    assert.ok(left.mobile < 3, `mobile still stores ${left.mobile} files`)

    const { buffer } = await desktop.readFileRaw(kept.cid)
    assert.ok(buffer.equals(kept.content))
    // The phone still seeds the kept file: it is the only source left.
    await seed.stop()
    await desktop.stop()
    const receiver = await startDesktop('receiver')
    await receiver.downloadFile(kept.link, null, { timeout: 60000 })
    const received = await receiver.readFileRaw(kept.cid)
    assert.ok(received.buffer.equals(kept.content))
  }
)
