import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const projectDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)))

// Set the product here so the same command works on Windows and on Pages.
const result = spawnSync(
  process.execPath,
  [
    path.join(projectDir, 'node_modules/expo/bin/cli'),
    'export',
    '--platform',
    'web',
    '--output-dir',
    'web-dist-mohe',
    // Metro's cache would keep the product of an earlier build.
    '--clear',
  ],
  {
    cwd: projectDir,
    stdio: 'inherit',
    env: {
      ...process.env,
      MOST_PRODUCT: 'inkbox',
      EXPO_PUBLIC_MOST_PRODUCT: 'inkbox',
    },
  }
)

if (result.error) throw result.error
process.exit(result.status ?? 1)
