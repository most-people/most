import { decode } from '@ipld/dag-pb'
import { UnixFS } from 'ipfs-unixfs'
import { CID } from 'multiformats/cid'
import { sha256 } from 'multiformats/hashes/sha2'

// Folder links (docs/protocol/v2/file-transfer.md §5.2): the drive of a
// folder CID holds only directory blocks; its files have their own CIDs.
export const DAG_PB_CODE = 0x70
const RAW_CODE = 0x55
// The importer splits directories into shards long before this size.
export const MAX_DIRECTORY_BLOCK_BYTES = 2 * 1024 * 1024
// A small manifest can link the same subfolder many times and describe a
// huge tree, so the work and the result are bounded, not just block sizes.
export const MAX_FOLDER_ENTRIES = 10000
const MAX_FOLDER_DEPTH = 64

export function isDagPbCid(cid) {
  return CID.parse(cid).code === DAG_PB_CODE
}

export async function matchesDagPbCid(cid, block) {
  const digest = await sha256.digest(block)
  return CID.create(1, DAG_PB_CODE, digest).toString() === cid
}

function tooLarge() {
  const error = new Error('This folder has too many files')
  error.code = 'FOLDER_TOO_LARGE'
  return error
}

/**
 * Lists the files of a folder as { path, cid, size }. `readBlock(cid)` must
 * return the block's bytes after checking them against the CID. Returns null
 * when the root is not a directory.
 */
export async function listFolderFiles(rootCid, readBlock) {
  const files = []
  let entries = 0

  const readNode = async cid => {
    const node = decode(await readBlock(cid))
    return { links: node.Links, unixfs: UnixFS.unmarshal(node.Data) }
  }

  const walk = async ({ links, unixfs }, prefix, depth) => {
    if (depth > MAX_FOLDER_DEPTH) throw tooLarge()
    // Shard links are named with a two-digit slot, followed by the entry's
    // name unless they lead to another shard of the same directory.
    const sharded = unixfs.type === 'hamt-sharded-directory'
    for (const link of links) {
      entries += 1
      if (entries > MAX_FOLDER_ENTRIES) throw tooLarge()
      const linkName = String(link.Name || '')
      const name = (sharded ? linkName.slice(2) : linkName).trim()
      const cid = link.Hash.toString()
      if (sharded && !name) {
        await walk(await readNode(cid), prefix, depth + 1)
        continue
      }
      if (!name) continue
      const path = prefix ? `${prefix}/${name}` : name
      if (link.Hash.code === RAW_CODE) {
        files.push({ path, cid, size: Number(link.Tsize) || 0 })
      } else if (link.Hash.code === DAG_PB_CODE) {
        const child = await readNode(cid)
        if (child.unixfs.isDirectory()) await walk(child, path, depth + 1)
        else files.push({ path, cid, size: Number(child.unixfs.fileSize()) })
      }
    }
  }

  const root = await readNode(rootCid)
  if (!root.unixfs.isDirectory()) return null
  await walk(root, '', 0)
  return files.sort((left, right) => left.path.localeCompare(right.path))
}
