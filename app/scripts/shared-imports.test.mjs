import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

// The Android build and CI install only app/node_modules. A file outside
// app/ resolves packages from the repository root instead, so every such file
// the mobile core reaches must import nothing but node: builtins and
// relative paths.
const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const backendDir = path.join(appDir, 'backend')
const IMPORT = /(?:^|\n)\s*(?:import|export)[^'"]*?from\s+['"]([^'"]+)['"]/g

function importsOf(file) {
  const source = fs.readFileSync(file, 'utf8')
  return [...source.matchAll(IMPORT)].map(match => match[1])
}

test('files outside app/ reached by the mobile core import no packages', () => {
  const entries = fs
    .readdirSync(backendDir)
    .filter(name => name.endsWith('.mjs') && !name.includes('.test'))
    .map(name => path.join(backendDir, name))
  const seen = new Set()
  const outside = []
  const queue = [...entries]
  while (queue.length > 0) {
    const file = queue.shift()
    if (seen.has(file)) continue
    seen.add(file)
    const isOutside = !file.startsWith(`${appDir}${path.sep}`)
    if (isOutside) outside.push(file)
    for (const specifier of importsOf(file)) {
      if (specifier.startsWith('.')) {
        queue.push(path.resolve(path.dirname(file), specifier))
      } else if (isOutside && !specifier.startsWith('node:')) {
        assert.fail(
          `${path.relative(appDir, file)} imports package "${specifier}"`
        )
      }
    }
  }
  assert.ok(outside.length > 0, 'expected shared files outside app/')
})
