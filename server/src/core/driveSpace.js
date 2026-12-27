// RocksDB blob garbage collection policies (rocksdb-native constants).
const REWRITE = 1
const NO_REWRITE = 2
const MIN_REWRITE_SHARE = 0.25
const MAX_REWRITE_BYTES = 1024 ** 3

// Bytes freed since live data was last rewritten, per open store.
const freedBytes = new WeakMap()

/**
 * Removes a file's blocks from this node and gives their disk space back.
 * `clear` only marks the blocks as free; the storage engine drops them when it
 * next compacts that range, which an idle node may never do. Compacting here
 * frees the space now.
 *
 * Two callers need this: deleting a file, and dropping the seed's copy after a
 * download. Reading from a seed's drive stores its blocks in this node's
 * Corestore, while the node keeps and seeds the content from its own drive, so
 * without this every downloaded file would take twice its size.
 *
 * `storedBytes` is the size of the files the node keeps. Returns the error
 * instead of throwing: failing to free space must not fail a verified download
 * or a deletion.
 */
export async function freeDriveEntry(drive, entryKey, storedBytes) {
  try {
    const entry = await drive.entry(entryKey, { wait: false })
    if (!entry?.value?.blob) return null
    await drive.clear(entryKey)
    await compactCore(
      drive.blobs.core,
      entry.value.blob.byteLength,
      storedBytes
    )
  } catch (err) {
    return err
  }
  return null
}

/**
 * Files share storage files of up to 256 MB, and one is removed only when
 * nothing in it is live, including the small index a deleted file leaves
 * behind. Freeing the rest means rewriting live data, and Hypercore's own
 * `compact()` does that for the oldest quarter of the whole store on every
 * call: gigabytes of writes, and of temporary space, per deletion on a large
 * node. So rewrite only once enough was freed, only about as much as was
 * freed, and at most MAX_REWRITE_BYTES at a time. Until then a deletion can
 * leave up to one such storage file behind.
 */
async function compactCore(core, bytes, storedBytes) {
  const { storage } = core.core
  const freed = (freedBytes.get(storage.store) || 0) + bytes
  const rewrite =
    freed >= Math.min(storedBytes * MIN_REWRITE_SHARE, MAX_REWRITE_BYTES)
  const share = Math.min(
    1,
    Math.min(freed, MAX_REWRITE_BYTES) / Math.max(storedBytes, 1)
  )
  freedBytes.set(storage.store, rewrite ? 0 : freed)

  const options = rewrite
    ? {
        blobGarbageCollectionPolicy: REWRITE,
        blobGarbageCollectionAgeCutoff: share,
      }
    : { blobGarbageCollectionPolicy: NO_REWRITE }
  const db = {
    compactRange: (start, end) => storage.db.compactRange(start, end, options),
  }
  await storage.compact.call({ db, core: storage.core })
}

/** Bytes of the files a node keeps, leaving out `cid`. */
export function storedBytesExcept(holdings, cid) {
  return holdings.reduce(
    (sum, holding) =>
      holding.cid === cid || holding.kind === 'collection'
        ? sum
        : sum + (holding.size || 0),
    0
  )
}
