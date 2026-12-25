// Native packages ship binaries for every platform. The Docker image runs on
// one, so the others (more than 100 MB) are removed from node_modules.
import { readdir, rm } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'

const root = process.argv[2] || 'node_modules'
const wanted = `${process.platform}-${process.arch}`

const entries = await readdir(root, { recursive: true, withFileTypes: true })
const targets = entries.filter(
  entry => entry.isDirectory() && basename(entry.parentPath) === 'prebuilds'
)
const packages = new Map()
for (const entry of targets) {
  const names = packages.get(entry.parentPath) || []
  packages.set(entry.parentPath, [...names, entry.name])
}
let pruned = 0
for (const [prebuilds, names] of packages) {
  // A package without a binary for this platform is left as it is.
  if (!names.includes(wanted)) {
    console.log(`Kept ${dirname(prebuilds)}: no ${wanted} build`)
    continue
  }
  pruned += 1
  for (const name of names) {
    if (name !== wanted) {
      await rm(join(prebuilds, name), { recursive: true, force: true })
    }
  }
}
console.log(`Kept ${wanted} builds of ${pruned} packages`)
