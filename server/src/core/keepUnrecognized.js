import fs from 'node:fs'
import path from 'node:path'

// Records the current version cannot read (for example v1 channels without a
// secret key) are not shown, but they are user data: copy them to a side
// file next to the list before the list is rewritten without them, so
// nothing is deleted silently. Only `node:` modules: the mobile core shares
// this file.
export const UNRECOGNIZED_SUFFIX = '-unrecognized.json'

export function keepUnrecognizedRecords(listPath, records) {
  if (!Array.isArray(records) || records.length === 0) return
  const sidePath = listPath.replace(/\.json$/, '') + UNRECOGNIZED_SUFFIX
  let kept = []
  try {
    const parsed = JSON.parse(fs.readFileSync(sidePath, 'utf8'))
    if (Array.isArray(parsed)) kept = parsed
  } catch {}
  const seen = new Set(kept.map(record => JSON.stringify(record)))
  const added = records.filter(record => !seen.has(JSON.stringify(record)))
  if (added.length === 0) return
  fs.mkdirSync(path.dirname(sidePath), { recursive: true })
  const tmpPath = `${sidePath}.tmp`
  fs.writeFileSync(tmpPath, JSON.stringify([...kept, ...added], null, 2))
  fs.renameSync(tmpPath, sidePath)
}
