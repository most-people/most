import assert from 'node:assert/strict'
import { it } from 'node:test'
import { encode, prepare } from '@ipld/dag-pb'
import { UnixFS } from 'ipfs-unixfs'
import { importer } from 'ipfs-unixfs-importer'
import { CID } from 'multiformats/cid'
import { sha256 } from 'multiformats/hashes/sha2'
import {
  DAG_PB_CODE,
  isDagPbCid,
  listFolderFiles,
  matchesDagPbCid,
} from './folder-links.mjs'

async function importFolder(files) {
  const blocks = new Map()
  const store = {
    put: async (cid, block) => {
      blocks.set(cid.toString(), block)
      return cid
    },
    get: async cid => blocks.get(cid.toString()),
    has: async cid => blocks.has(cid.toString()),
  }
  let root = null
  const cids = new Map()
  for await (const entry of importer(files, store, {
    cidVersion: 1,
    rawLeaves: true,
    wrapWithDirectory: false,
  })) {
    root = entry.cid.toString()
    cids.set(entry.path, root)
  }
  return { root, blocks, cids }
}

async function directory(links) {
  const data = new UnixFS({ type: 'directory' }).marshal()
  const block = encode(prepare({ Data: data, Links: links }))
  const cid = CID.create(1, DAG_PB_CODE, await sha256.digest(block))
  return { cid, block }
}

it('lists nested files with their paths, CIDs and sizes', async () => {
  const big = new Uint8Array(3 * 1024 * 1024).fill(7)
  const { root, blocks, cids } = await importFolder([
    { path: 'Trip/b.txt', content: [Buffer.from('bb')] },
    { path: 'Trip/day 1/a.txt', content: [Buffer.from('a')] },
    { path: 'Trip/day 1/big.bin', content: [big] },
  ])
  assert.deepEqual(await listFolderFiles(root, async cid => blocks.get(cid)), [
    { path: 'b.txt', cid: cids.get('Trip/b.txt'), size: 2 },
    { path: 'day 1/a.txt', cid: cids.get('Trip/day 1/a.txt'), size: 1 },
    {
      path: 'day 1/big.bin',
      cid: cids.get('Trip/day 1/big.bin'),
      size: big.byteLength,
    },
  ])
  assert.equal(isDagPbCid(root), true)
  assert.equal(isDagPbCid(cids.get('Trip/b.txt')), false)
  // The root of a large file is not a folder.
  const file = cids.get('Trip/day 1/big.bin')
  assert.equal(await listFolderFiles(file, async cid => blocks.get(cid)), null)
})

it('lists a folder large enough to be sharded', async () => {
  const names = Array.from(
    { length: 3000 },
    (_, i) => `${'long-name-'.repeat(8)}${String(i).padStart(4, '0')}.txt`
  )
  const { root, blocks } = await importFolder(
    names.map(name => ({ path: `Big/${name}`, content: [Buffer.from(name)] }))
  )
  const files = await listFolderFiles(root, async cid => blocks.get(cid))
  assert.deepEqual(
    files.map(file => file.path),
    names
  )
})

it('checks a block against its CID', async () => {
  const { cid, block } = await directory([])
  assert.equal(await matchesDagPbCid(cid.toString(), block), true)
  const changed = Uint8Array.from(block)
  changed[changed.length - 1] ^= 1
  assert.equal(await matchesDagPbCid(cid.toString(), changed), false)
})

it('refuses a small manifest that unfolds into a huge tree', async () => {
  const blocks = new Map()
  let current = await directory([])
  blocks.set(current.cid.toString(), current.block)
  for (let depth = 0; depth < 20; depth += 1) {
    current = await directory(
      Array.from({ length: 10 }, (_, i) => ({
        Name: `d${i}`,
        Tsize: 1,
        Hash: current.cid,
      }))
    )
    blocks.set(current.cid.toString(), current.block)
  }
  await assert.rejects(
    listFolderFiles(current.cid.toString(), async cid => blocks.get(cid)),
    { code: 'FOLDER_TOO_LARGE' }
  )
})
