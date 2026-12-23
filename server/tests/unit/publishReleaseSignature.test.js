import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  checkManifestAgainstRelease,
  parseArgs,
} from '../../../scripts/publish-release-signature.mjs'

const manifest = {
  version: '0.9.1',
  assets: [
    { filename: 'MostBox-0.9.1-win-x64-setup.exe', size: 100 },
    { filename: 'mostbox-android-0.9.1-release.apk', size: 200 },
  ],
}
const release = [
  { name: 'MostBox-0.9.1-win-x64-setup.exe', size: 100 },
  { name: 'mostbox-android-0.9.1-release.apk', size: 200 },
  { name: 'mostbox-android-0.9.1-release.apk.sha256.txt', size: 90 },
]

describe('publish-release-signature', () => {
  it('accepts a manifest that matches the release', () => {
    assert.deepEqual(
      checkManifestAgainstRelease(manifest, '0.9.1', release),
      []
    )
  })

  it('refuses a manifest of another version', () => {
    const problems = checkManifestAgainstRelease(manifest, '0.9.2', release)
    assert.equal(problems.length, 1)
    assert.match(problems[0], /0\.9\.1 is not 0\.9\.2/)
  })

  it('refuses missing assets, other sizes and an empty list', () => {
    const problems = checkManifestAgainstRelease(
      {
        version: '0.9.1',
        assets: [
          { filename: 'MostBox-0.9.1-win-x64-setup.exe', size: 101 },
          { filename: 'MostBox-0.9.1-mac-x64.dmg', size: 5 },
        ],
      },
      '0.9.1',
      release
    )
    assert.equal(problems.length, 2)
    assert.match(problems[0], /manifest size 101, GitHub Release size 100/)
    assert.match(problems[1], /mac-x64\.dmg is not in the GitHub Release/)
    assert.deepEqual(
      checkManifestAgainstRelease(
        { version: '0.9.1', assets: [] },
        '0.9.1',
        []
      ),
      ['manifest lists no assets']
    )
  })

  it('parses flags and --dry-run', () => {
    assert.deepEqual(
      parseArgs(['--key', 'k.pem', '--dry-run', '--tag', 'v1.0.0']),
      {
        'dry-run': true,
        key: 'k.pem',
        tag: 'v1.0.0',
      }
    )
    assert.throws(() => parseArgs(['--key']), /Invalid argument/)
  })
})
