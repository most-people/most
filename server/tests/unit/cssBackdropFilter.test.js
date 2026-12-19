import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { transform } from 'lightningcss'

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
)
const STYLES = path.join(ROOT, 'src/styles')

// Vite 8 minifies CSS with lightningcss for its default build target
// ('baseline-widely-available').
const TARGETS = {
  chrome: 111 << 16,
  edge: 111 << 16,
  firefox: 114 << 16,
  safari: (16 << 16) | (4 << 8),
}

describe('production CSS keeps unprefixed backdrop-filter', () => {
  // When `backdrop-filter` is followed by `-webkit-backdrop-filter`,
  // lightningcss keeps only the prefixed one, which Chrome ignores: every
  // glass surface and dialog lost its blur (2026-12-11). Put the prefixed
  // line first or leave it out.
  for (const file of fs.readdirSync(STYLES).filter(f => f.endsWith('.css'))) {
    it(file, () => {
      const { code } = transform({
        filename: file,
        code: fs.readFileSync(path.join(STYLES, file)),
        minify: true,
        targets: TARGETS,
      })
      const broken = code
        .toString()
        .match(/[^{}]*\{[^{}]*\}/g)
        ?.filter(
          rule =>
            rule.includes('-webkit-backdrop-filter:') &&
            !/[;{]backdrop-filter:/.test(rule)
        )
      assert.deepEqual(broken || [], [])
    })
  }
})
