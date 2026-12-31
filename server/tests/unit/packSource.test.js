import { test } from 'node:test'
import assert from 'node:assert'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import JSZip from 'jszip'

import { packSource } from '../../../scripts/pack-source.mjs'

function createProject(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'most-pack-source-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const files = {
    'package.json': '{"version":"1.2.3"}',
    '.gitignore': '.env\nnode_modules/\n',
    '.env': 'SECRET=1',
    'node_modules/dep/index.js': '',
    'src/main.js': 'committed',
    'docs/guide.md': '',
    'docs/evidence/run.json': '',
    'app/store-assets/shot.png': '',
  }
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true })
    fs.writeFileSync(path.join(root, name), content)
  }
  return root
}

async function readArchive(archivePath) {
  const zip = await JSZip.loadAsync(fs.readFileSync(archivePath))
  const names = Object.values(zip.files)
    .filter(entry => !entry.dir)
    .map(entry => entry.name)
    .sort()
  return { zip, names }
}

const EXPECTED = [
  'most-1.2.3/.gitignore',
  'most-1.2.3/docs/guide.md',
  'most-1.2.3/package.json',
  'most-1.2.3/src/main.js',
]

test('a clone packs committed files only', async t => {
  const root = createProject(t)
  const git = (...args) =>
    execFileSync(
      'git',
      ['-c', 'user.name=t', '-c', 'user.email=t@localhost', ...args],
      { cwd: root, stdio: 'ignore' }
    )
  git('init')
  git('add', '.')
  git('-c', 'commit.gpgsign=false', 'commit', '-m', 'init')
  fs.writeFileSync(path.join(root, 'private.key'), 'untracked')
  fs.writeFileSync(path.join(root, 'src/main.js'), 'not committed')

  const output = path.join(root, 'out', 'source.zip')
  packSource(output, root)
  const { zip, names } = await readArchive(output)
  assert.deepStrictEqual(names, EXPECTED)
  assert.strictEqual(
    await zip.file('most-1.2.3/src/main.js').async('string'),
    'committed'
  )
})

test('a folder without a repository packs what .gitignore allows', async t => {
  const root = createProject(t)
  const output = path.join(root, 'node_modules', 'source.zip')
  packSource(output, root)
  assert.deepStrictEqual((await readArchive(output)).names, EXPECTED)
  assert.strictEqual(fs.existsSync(path.join(root, '.git')), false)
})
