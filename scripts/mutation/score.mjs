// Mutation score for the three paths gated in AGENTS.md: CID calculation and
// download verification, holding recovery, most:// parsing.
//
// Score = (killed + timed out) / (all mutants - listed equivalent mutants).
// Equivalent mutants are listed one by one with a reason in
// equivalent-mutants.json; any other survivor counts against the score.
// The download-CID comparison (`downloadedCidString !== cidString`) must
// have every mutant killed.
//
// Usage: node scripts/mutation/score.mjs [report.json[.gz] ...]
// Default reports: the jsonReporter outputs of stryker.{cid,engine}.json.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

const GATE = 0.85
const COMPARISON = 'downloadedCidString !== cidString'
const here = path.dirname(fileURLToPath(import.meta.url))
const repo = path.resolve(here, '../..')

const reports = process.argv.slice(2)
if (reports.length === 0) {
  reports.push(
    path.join(repo, '.codex-logs/mutation/cid.json'),
    path.join(repo, '.codex-logs/mutation/engine.json')
  )
}

const equivalents = JSON.parse(
  fs.readFileSync(path.join(here, 'equivalent-mutants.json'), 'utf8')
)
const keyOf = (file, line, column, end, mutator, replacement) =>
  [file, line, column, end, mutator, replacement].join('|')
const unused = new Map(
  equivalents.map(item => [
    keyOf(
      item.file,
      item.line,
      item.column,
      item.end,
      item.mutator,
      item.replacement
    ),
    item,
  ])
)

function readReport(file) {
  const raw = fs.readFileSync(file)
  const text = file.endsWith('.gz') ? zlib.gunzipSync(raw) : raw
  return JSON.parse(text.toString('utf8'))
}

function relativeFile(file) {
  const normalized = file.replace(/\\/g, '/')
  const at = normalized.lastIndexOf('server/')
  return at === -1 ? normalized : normalized.slice(at)
}

const problems = []
const uncovered = []
let total = 0
let detected = 0
let equivalent = 0
let comparisonMutants = 0

for (const report of reports) {
  const { files } = readReport(report)
  for (const [name, entry] of Object.entries(files)) {
    const file = relativeFile(name)
    const lines = entry.source.split('\n')
    for (const mutant of entry.mutants) {
      const { line, column } = mutant.location.start
      const { end } = mutant.location
      const key = keyOf(
        file,
        line,
        column,
        `${end.line}:${end.column}`,
        mutant.mutatorName,
        mutant.replacement
      )
      const listed = unused.get(key)
      if (listed) unused.delete(key)
      const isDetected =
        mutant.status === 'Killed' || mutant.status === 'Timeout'
      total += 1

      if (lines[line - 1]?.includes(COMPARISON)) {
        comparisonMutants += 1
        if (!isDetected) {
          problems.push(
            `CID comparison mutant not killed: ${file}:${line} ${mutant.mutatorName}`
          )
        }
      }

      if (isDetected) {
        detected += 1
        if (listed) {
          problems.push(
            `listed as equivalent but killed: ${file}:${line} ${mutant.mutatorName}`
          )
        }
      } else if (listed) {
        equivalent += 1
      } else if (
        mutant.status === 'Survived' ||
        mutant.status === 'NoCoverage'
      ) {
        uncovered.push(
          `${file}:${line}:${column} ${mutant.mutatorName} -> ${JSON.stringify(mutant.replacement)}`
        )
      } else {
        problems.push(
          `unexpected status ${mutant.status}: ${file}:${line} ${mutant.mutatorName}`
        )
      }
    }
  }
}

for (const item of unused.values()) {
  problems.push(
    `listed equivalent mutant not in the reports (code moved?): ${item.file}:${item.line} ${item.mutator}`
  )
}
if (comparisonMutants === 0) {
  problems.push(`no mutant found on the CID comparison (${COMPARISON})`)
}

const scored = total - equivalent
const score = scored === 0 ? 0 : detected / scored
console.log(`mutants             ${total}`)
console.log(`killed or timed out ${detected}`)
console.log(`listed equivalent   ${equivalent}`)
console.log(`other survivors     ${uncovered.length}`)
console.log(
  `CID comparison      ${comparisonMutants} mutants, all killed: ${
    problems.every(p => !p.startsWith('CID comparison')) ? 'yes' : 'no'
  }`
)
console.log(
  `score               ${detected}/${scored} = ${(score * 100).toFixed(2)}% (gate ${GATE * 100}%)`
)
for (const item of uncovered) console.log(`  survivor: ${item}`)
for (const item of problems) console.error(`  problem: ${item}`)

process.exitCode = problems.length === 0 && score >= GATE ? 0 : 1
