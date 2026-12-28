function resolvePath(value, pathApi) {
  if (!value || !pathApi?.resolve) return ''
  try {
    return pathApi.resolve(String(value))
  } catch {
    return ''
  }
}

function comparePath(value, pathApi) {
  const resolved = resolvePath(value, pathApi)
  return pathApi?.sep === '\\' ? resolved.toLowerCase() : resolved
}

export function isPathInsideDirectory(candidate, parent, pathApi) {
  const resolvedCandidate = resolvePath(candidate, pathApi)
  const resolvedParent = resolvePath(parent, pathApi)
  if (!resolvedCandidate || !resolvedParent) return false

  const candidateForCompare = comparePath(resolvedCandidate, pathApi)
  const parentForCompare = comparePath(resolvedParent, pathApi)
  if (candidateForCompare === parentForCompare) return false

  return candidateForCompare.startsWith(`${parentForCompare}${pathApi.sep}`)
}

export function getInternalHoldingCleanupPaths(record = {}, pathApi) {
  const cleanupPath = resolvePath(record.localPath, pathApi)
  if (
    !cleanupPath ||
    !isPathInsideDirectory(cleanupPath, record.downloadPath, pathApi)
  ) {
    return []
  }
  return [cleanupPath]
}

export function removeHoldingRecord(holdings, cid) {
  const list = Array.isArray(holdings) ? holdings : []
  const nextHoldings = list.filter(holding => holding?.cid !== cid)
  return {
    holdings: nextHoldings,
    removed: nextHoldings.length !== list.length,
  }
}

// Files in the app-internal downloads folder that no holding points at. A
// crash between saving a download and recording its holding leaves such a
// file, and a retry saves the same CID under a new name. `<cid>.part` is the
// resume cache of a download that is not held yet, so it stays.
export function getStrayDownloadPaths(names, holdings, downloadPath, pathApi) {
  const list = Array.isArray(holdings) ? holdings : []
  const referenced = new Set(
    list
      .map(holding => resolvePath(holding?.localPath, pathApi))
      .filter(Boolean)
      .map(value => comparePath(value, pathApi))
  )
  const held = new Set(list.map(holding => holding?.cid))
  return (Array.isArray(names) ? names : [])
    .filter(name => {
      const match = /^(baf[a-z2-7]+)\.part$/.exec(name)
      if (match) return held.has(match[1])
      const candidate = pathApi.join(downloadPath, name)
      return !referenced.has(comparePath(candidate, pathApi))
    })
    .map(name => pathApi.join(downloadPath, name))
}

// Exported files are second copies. Over this total the largest are removed
// first: chat keeps showing its small images and playing voice from them. One
// handed out a moment ago may still be waiting for a folder to be picked.
export const MAX_EXPORT_BYTES = 256 * 1024 * 1024
export const EXPORT_MIN_AGE = 10 * 60 * 1000

/** CIDs to drop from `exports`, a Map of CID -> { size, usedAt }. */
export function getExpiredExports(exports, now) {
  let total = 0
  for (const item of exports.values()) total += item.size
  const expired = []
  const removable = [...exports]
    .filter(([, item]) => now - item.usedAt >= EXPORT_MIN_AGE)
    .sort(([, left], [, right]) => right.size - left.size)
  for (const [cid, item] of removable) {
    if (total <= MAX_EXPORT_BYTES) break
    expired.push(cid)
    total -= item.size
  }
  return expired
}
