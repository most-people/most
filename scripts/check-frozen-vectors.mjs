// Protocol freeze check (decentralization-plan.md, "1.0.0 起"): from 1.0.0
// the protocol test vectors may only grow. Every vector file of the frozen
// release must still exist, and every value in it must be unchanged: object
// keys may be added, arrays may only be appended to. "description" text and
// draft protocols are not frozen.
//
// Usage: node scripts/check-frozen-vectors.mjs [--base <git ref>]
// Without --base it uses the tag v1.0.0, and passes with a note while that
// tag does not exist (before 1.0.0 the protocol may still change).
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const VECTOR_DIR = 'docs/protocol/vectors'
export const DEFAULT_BASE = 'v1.0.0'
// Draft protocols stay outside the freeze (envelope.md §7).
export const DRAFT_VECTORS = new Set(['v2/gomoku.json'])
const PROSE_KEYS = new Set(['description'])

function describe(value) {
  const text = JSON.stringify(value)
  return text.length > 80 ? `${text.slice(0, 77)}...` : text
}

/**
 * Differences that are not additions, as "path: reason" strings.
 * @param {unknown} base frozen value
 * @param {unknown} head current value
 * @param {string} at JSON path for messages
 * @returns {string[]}
 */
export function frozenChanges(base, head, at = '$') {
  if (Array.isArray(base)) {
    if (!Array.isArray(head)) return [`${at}: was an array`]
    if (head.length < base.length) {
      return [`${at}: had ${base.length} items, now ${head.length}`]
    }
    return base.flatMap((item, index) =>
      frozenChanges(item, head[index], `${at}[${index}]`)
    )
  }
  if (base !== null && typeof base === 'object') {
    if (head === null || typeof head !== 'object' || Array.isArray(head)) {
      return [`${at}: was an object`]
    }
    return Object.keys(base).flatMap(key => {
      if (PROSE_KEYS.has(key)) return []
      if (!Object.hasOwn(head, key)) return [`${at}.${key}: removed`]
      return frozenChanges(base[key], head[key], `${at}.${key}`)
    })
  }
  if (!Object.is(base, head)) {
    return [`${at}: ${describe(base)} -> ${describe(head)}`]
  }
  return []
}

function git(args, cwd) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 64 * 1024 * 1024,
  })
}

export function refExists(ref, cwd) {
  try {
    git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], cwd)
    return true
  } catch {
    return false
  }
}

/** Vector files at a ref, relative to VECTOR_DIR, drafts left out. */
export function frozenFiles(ref, cwd) {
  return git(['ls-tree', '-r', '--name-only', ref, '--', VECTOR_DIR], cwd)
    .split('\n')
    .filter(file => file.endsWith('.json'))
    .map(file => path.posix.relative(VECTOR_DIR, file))
    .filter(file => !DRAFT_VECTORS.has(file))
}

/**
 * Compare the working tree's vectors with those at `ref`.
 * @returns {{ file: string, problems: string[] }[]}
 */
export function checkAgainst(ref, cwd) {
  const results = []
  for (const file of frozenFiles(ref, cwd)) {
    const base = JSON.parse(git(['show', `${ref}:${VECTOR_DIR}/${file}`], cwd))
    const headPath = path.join(cwd, VECTOR_DIR, file)
    if (!fs.existsSync(headPath)) {
      results.push({ file, problems: ['file removed'] })
      continue
    }
    const head = JSON.parse(fs.readFileSync(headPath, 'utf8'))
    const problems = frozenChanges(base, head)
    if (problems.length > 0) results.push({ file, problems })
  }
  return results
}

function main(argv) {
  const cwd = process.cwd()
  const baseIndex = argv.indexOf('--base')
  const explicit = baseIndex !== -1 ? argv[baseIndex + 1] : undefined
  if (baseIndex !== -1 && !explicit) {
    console.error('--base needs a git ref')
    return 2
  }
  const ref = explicit || DEFAULT_BASE
  if (!refExists(ref, cwd)) {
    if (explicit) {
      console.error(`Unknown git ref: ${ref}`)
      return 2
    }
    console.log(
      `No ${DEFAULT_BASE} tag yet: the protocol is not frozen, nothing to check.`
    )
    return 0
  }
  const results = checkAgainst(ref, cwd)
  if (results.length === 0) {
    console.log(`Protocol vectors only grew since ${ref}.`)
    return 0
  }
  console.error(`Frozen protocol vectors changed since ${ref}:`)
  for (const { file, problems } of results) {
    for (const problem of problems) console.error(`  ${file} ${problem}`)
  }
  console.error(
    'Frozen vectors may only gain keys or array items. A change that needs ' +
      'this is a breaking protocol change: ask the founder first.'
  )
  return 1
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2))
}
