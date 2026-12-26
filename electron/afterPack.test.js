import assert from 'node:assert'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, it } from 'node:test'
import afterPack from './afterPack.cjs'

const PREBUILDS = [
  'android-arm64',
  'darwin-arm64',
  'darwin-x64',
  'ios-arm64',
  'linux-x64',
  'win32-x64',
]

async function pack(platform, arch, resources) {
  const appOutDir = fs.mkdtempSync(path.join(os.tmpdir(), 'most-afterpack-'))
  try {
    const resourcesDir = path.join(appOutDir, resources)
    const prebuilds = path.join(
      resourcesDir,
      'app.asar.unpacked/node_modules/sodium-native/prebuilds'
    )
    for (const name of PREBUILDS) {
      fs.mkdirSync(path.join(prebuilds, name), { recursive: true })
    }
    await afterPack({
      appOutDir,
      arch,
      electronPlatformName: platform,
      packager: { getResourcesDir: () => resourcesDir },
    })
    return fs.readdirSync(prebuilds)
  } finally {
    fs.rmSync(appOutDir, { force: true, recursive: true })
  }
}

describe('afterPack', () => {
  it('keeps only the target prebuilds inside a macOS bundle', async () => {
    const resources = 'MostBox.app/Contents/Resources'
    assert.deepStrictEqual(await pack('darwin', 3, resources), ['darwin-arm64'])
    assert.deepStrictEqual(await pack('darwin', 1, resources), ['darwin-x64'])
  })

  it('keeps only the target prebuilds on Windows', async () => {
    assert.deepStrictEqual(await pack('win32', 1, 'resources'), ['win32-x64'])
  })
})
