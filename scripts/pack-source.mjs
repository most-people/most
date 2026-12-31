import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Every app carries its own source, so the code stays available when the
// repository does not. Test evidence and store screenshots are left out: they
// are larger than all the code and no build needs them.
const EXCLUDED = ['docs/evidence', 'app/store-assets']

const defaultRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
)

export function packSource(outputPath, root = defaultRoot) {
  const { version } = JSON.parse(
    fs.readFileSync(path.join(root, 'package.json'), 'utf8')
  )
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'most-source-'))
  try {
    const { git, tree } = openTree(root, workDir)
    const archivePath = path.join(workDir, 'source.zip')
    git(
      'archive',
      '--format=zip',
      `--prefix=most-${version}/`,
      `--output=${archivePath}`,
      tree,
      '--',
      '.',
      ...EXCLUDED.map(entry => `:(exclude)${entry}`)
    )
    const archive = fs.readFileSync(archivePath)
    // Rewriting the same bytes would make a running Metro server reload.
    if (
      !fs.existsSync(outputPath) ||
      !fs.readFileSync(outputPath).equals(archive)
    ) {
      fs.mkdirSync(path.dirname(outputPath), { recursive: true })
      fs.writeFileSync(outputPath, archive)
    }
    return archive.length
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true })
  }
}

function openTree(root, workDir) {
  // In a clone only committed files are packed, so nothing private that lies
  // in the working folder can end up in a release.
  if (fs.existsSync(path.join(root, '.git'))) {
    const git = (...args) => runGit(root, args)
    if (git('status', '--porcelain', '--untracked-files=no').trim()) {
      console.warn('[source] uncommitted changes are not in the source archive')
    }
    return { git, tree: 'HEAD' }
  }

  // Without a repository (Docker, or a build from this very archive) take the
  // files that .gitignore allows.
  const gitDir = path.join(workDir, 'git')
  const git = (...args) =>
    runGit(root, [`--git-dir=${gitDir}`, `--work-tree=${root}`, ...args])
  git('init', '--quiet')
  git('add', '--all', '.')
  return { git, tree: git('write-tree').trim() }
}

function runGit(cwd, args) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  })
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const output = process.argv[2]
  if (!output) throw new Error('Usage: node scripts/pack-source.mjs <output>')
  const size = packSource(path.resolve(output))
  console.log(`[source] ${output} (${(size / 1024 / 1024).toFixed(2)} MiB)`)
}
