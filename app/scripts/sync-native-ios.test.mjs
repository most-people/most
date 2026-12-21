import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, it } from 'node:test'

import {
  applyIosNetworkPolicy,
  applyIosMediaPermissions,
  applyIosVersionInfo,
  resolveIosAppIconFilename,
  resolveIosIconPath,
  syncIosAppIcon,
  syncNativeIosProject,
} from './sync-native-ios.mjs'

const staleInfoPlist = `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
<dict>
  <key>CFBundleShortVersionString</key>
  <string>0.4.9</string>
  <key>CFBundleVersion</key>
  <string>409</string>
  <key>NSAppTransportSecurity</key>
  <dict>
    <key>NSAllowsArbitraryLoads</key>
    <false/>
  </dict>
</dict>
</plist>
`

describe('iOS native project synchronization', () => {
  it('synchronizes the native version and build number', () => {
    const result = applyIosVersionInfo(staleInfoPlist, '0.5.0', '500')

    assert.match(
      result,
      /<key>CFBundleShortVersionString<\/key>\s*<string>0\.5\.0<\/string>/
    )
    assert.match(result, /<key>CFBundleVersion<\/key>\s*<string>500<\/string>/)
    assert.equal(applyIosVersionInfo(result, '0.5.0', '500'), result)
  })

  it('rejects invalid release values and missing plist keys', () => {
    assert.throws(() => applyIosVersionInfo(staleInfoPlist, '0.5', '500'))
    assert.throws(() => applyIosVersionInfo(staleInfoPlist, '0.5.0', '0'))
    assert.throws(() => applyIosVersionInfo('<plist/>', '0.5.0', '500'))
  })

  it('synchronizes the cleartext network policy from app config', () => {
    const enabled = applyIosNetworkPolicy(staleInfoPlist, true)
    assert.match(enabled, /<key>NSAllowsArbitraryLoads<\/key>\s*<true\/>/)
    assert.equal(applyIosNetworkPolicy(enabled, true), enabled)
    assert.throws(() => applyIosNetworkPolicy('<plist/>', true))
  })

  it('adds media permission descriptions to an existing project without changing nested dictionaries', () => {
    const descriptions = {
      NSCameraUsageDescription: 'Camera & photos <selected>',
      NSPhotoLibraryUsageDescription: 'Select a photo',
    }
    const result = applyIosMediaPermissions(staleInfoPlist, descriptions)
    assert.match(
      result,
      /<\/dict>\s*<key>NSCameraUsageDescription<\/key>\s*<string>Camera &amp; photos &lt;selected&gt;<\/string>/
    )
    assert.match(
      result,
      /<key>NSPhotoLibraryUsageDescription<\/key>\s*<string>Select a photo<\/string>\s*<\/dict>\s*<\/plist>/
    )
    assert.equal(applyIosMediaPermissions(result, descriptions), result)
    const updated = applyIosMediaPermissions(result, {
      NSCameraUsageDescription: 'Take a photo',
    })
    assert.match(
      updated,
      /<key>NSCameraUsageDescription<\/key>\s*<string>Take a photo<\/string>/
    )
    assert.equal((updated.match(/NSCameraUsageDescription/g) || []).length, 1)
    assert.throws(() => applyIosMediaPermissions('<plist/>', descriptions))
  })

  it('finds the 1024 app icon entry in the asset catalog', () => {
    const filename = resolveIosAppIconFilename({
      images: [
        {
          filename: 'Dark-1024.png',
          size: '1024x1024',
          appearances: [{ appearance: 'luminosity', value: 'dark' }],
        },
        { filename: 'App-Icon-1024x1024@1x.png', size: '1024x1024' },
      ],
    })
    assert.equal(filename, 'App-Icon-1024x1024@1x.png')
    assert.throws(() => resolveIosAppIconFilename({ images: [] }))
    assert.throws(() =>
      resolveIosAppIconFilename({
        images: [{ filename: '../App-Icon.png', size: '1024x1024' }],
      })
    )
  })

  it('copies the app icon into the iOS asset catalog only when it changed', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mostbox-ios-icon-'))
    try {
      const appIconSetDir = path.join(root, 'AppIcon.appiconset')
      fs.mkdirSync(appIconSetDir)
      fs.writeFileSync(
        path.join(appIconSetDir, 'Contents.json'),
        JSON.stringify({
          images: [
            {
              filename: 'App-Icon-1024x1024@1x.png',
              idiom: 'universal',
              platform: 'ios',
              size: '1024x1024',
            },
          ],
        })
      )
      const iconSource = path.join(root, 'icon.png')
      fs.writeFileSync(iconSource, 'new-icon-bytes')

      assert.equal(syncIosAppIcon({ iconSource, appIconSetDir }), true)
      assert.equal(
        fs.readFileSync(
          path.join(appIconSetDir, 'App-Icon-1024x1024@1x.png'),
          'utf8'
        ),
        'new-icon-bytes'
      )
      assert.equal(syncIosAppIcon({ iconSource, appIconSetDir }), false)

      assert.throws(() =>
        syncIosAppIcon({
          iconSource: path.join(root, 'missing.png'),
          appIconSetDir,
        })
      )
      assert.throws(() =>
        syncIosAppIcon({
          iconSource,
          appIconSetDir: path.join(root, 'missing.appiconset'),
        })
      )
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  })

  it('skips the native project when Info.plist is absent', () => {
    assert.equal(
      syncNativeIosProject({
        infoPlistPath: '/tmp/mostbox-missing-Info.plist',
      }),
      false
    )
  })
})

describe('iOS app icon source', () => {
  it('prefers ios.icon over the shared icon like Expo does', () => {
    assert.equal(
      resolveIosIconPath({ icon: './assets/icon.png' }),
      './assets/icon.png'
    )
    assert.equal(
      resolveIosIconPath({
        icon: './assets/icon.png',
        ios: { icon: './assets/ios-icon.png' },
      }),
      './assets/ios-icon.png'
    )
    assert.equal(
      resolveIosIconPath({
        icon: './assets/icon.png',
        ios: { icon: { light: './assets/ios-light.png' } },
      }),
      './assets/ios-light.png'
    )
    assert.equal(
      resolveIosIconPath({ icon: './assets/icon.png', ios: { icon: ' ' } }),
      './assets/icon.png'
    )
    assert.equal(resolveIosIconPath({}), './assets/icon.png')
  })
})
