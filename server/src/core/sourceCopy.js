/**
 * Removes a seed's blocks after they were read into a file. Reading from a
 * seed's drive stores its blocks in this node's Corestore; the node then
 * keeps and seeds the content from its own drive, so without this every
 * downloaded file takes twice its size for good. `clear` only marks the
 * blocks as free: compacting gives the space back now instead of whenever
 * the storage engine next compacts that range.
 *
 * Failing to free space must not fail a download that is already verified.
 */
export async function dropSourceCopy(drive, entryKey) {
  try {
    await drive.clear(entryKey)
    await drive.blobs?.core.compact()
  } catch (err) {
    return err
  }
  return null
}
