import assert from 'node:assert/strict'
import fs from 'node:fs'
import { describe, it } from 'node:test'

import {
  applyExternalNativeBuildConfig,
  applyAndroidManifestPolicy,
  applyAndroidMinSdkVersionConfig,
  applyAndroidPackageConfig,
  applyKotlinPackageDeclaration,
  applyPlayReleaseSigningConfig,
  applySplashColorsXml,
  applyLinkMainActivity,
  applySplashMainActivity,
  applySplashStringsXml,
  applySplashStylesXml,
  isStaleAndroidPackage,
  loadSplashPluginHelpers,
  removePlayReleaseSigningConfig,
  repairMissingReleaseGradleConfig,
  resolveProductProfile,
  resolveAndroidManifestPolicy,
  resolveSplashPluginProps,
  resolveVersionCode,
} from './sync-native-android.mjs'
import {
  getBareBundleFileName,
  shouldSyncEasAndroidNativeProject,
} from './bundle-bare.mjs'

describe('Android native project synchronization', () => {
  it('keeps optional media permissions available in Most and blocked in 墨盒', () => {
    const config = {
      android: {
        permissions: [
          'INTERNET',
          'CAMERA',
          'RECORD_AUDIO',
          'POST_NOTIFICATIONS',
        ],
        blockedPermissions: ['android.permission.READ_EXTERNAL_STORAGE'],
      },
    }
    const most = resolveAndroidManifestPolicy(
      config,
      resolveProductProfile('most')
    )
    assert.deepEqual(most.permissions, config.android.permissions)
    const inkbox = resolveAndroidManifestPolicy(
      config,
      resolveProductProfile('inkbox')
    )
    assert.deepEqual(inkbox.permissions, ['INTERNET'])
    assert.ok(inkbox.blockedPermissions.includes('android.permission.CAMERA'))
    assert.ok(
      inkbox.blockedPermissions.includes('android.permission.RECORD_AUDIO')
    )
    assert.ok(
      inkbox.blockedPermissions.includes(
        'android.permission.POST_NOTIFICATIONS'
      )
    )
    const manifest =
      '<manifest><uses-permission android:name="android.permission.CAMERA"/><uses-permission android:name="android.permission.RECORD_AUDIO"/><uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS"/><application></application></manifest>'
    const result = applyAndroidManifestPolicy(manifest, inkbox)
    assert.doesNotMatch(result, /MODIFY_AUDIO_SETTINGS"\/>/)
    assert.match(result, /FOREGROUND_SERVICE_MICROPHONE" tools:node="remove"/)
    assert.match(result, /MediaProjectionService" tools:node="remove"/)
    assert.equal(applyAndroidManifestPolicy(result, inkbox), result)
    assert.match(result, /CAMERA" tools:node="remove"/)
    assert.match(result, /RECORD_AUDIO" tools:node="remove"/)
    assert.match(result, /POST_NOTIFICATIONS" tools:node="remove"/)

    // Building MostBox next in the same directory drops those removals.
    const mostNext = resolveAndroidManifestPolicy(
      {
        android: {
          permissions: ['RECORD_AUDIO'],
          blockedPermissions: ['android.permission.VIBRATE'],
        },
      },
      resolveProductProfile('most')
    )
    const switched = applyAndroidManifestPolicy(result, mostNext)
    assert.doesNotMatch(
      switched,
      /(MODIFY_AUDIO_SETTINGS|FOREGROUND_SERVICE_MICROPHONE|CAMERA)" tools:node="remove"/
    )
    assert.match(switched, /RECORD_AUDIO"\/>/)
    assert.match(switched, /VIBRATE" tools:node="remove"/)
    assert.equal(applyAndroidManifestPolicy(switched, mostNext), switched)
  })
  it('resolves shared Most and 墨盒 build profiles', () => {
    assert.equal(resolveProductProfile('most').appName, 'MostBox')
    assert.equal(resolveProductProfile('most').androidPackage, 'most.box')
    assert.equal(resolveProductProfile('inkbox').appName, '墨盒')
    assert.equal(resolveProductProfile('mohe').androidPackage, 'most.people')
    assert.equal(resolveProductProfile('invalid').id, 'most')
  })

  it('uses the configured version code and only syncs EAS Android builds', () => {
    assert.equal(resolveVersionCode(407, '0.4.6'), 407)
    assert.equal(resolveVersionCode(undefined, '0.4.6'), 406)
    assert.equal(shouldSyncEasAndroidNativeProject('android', 'android'), true)
    assert.equal(shouldSyncEasAndroidNativeProject('ios', 'ios'), false)
    assert.equal(shouldSyncEasAndroidNativeProject('android', undefined), false)
    assert.equal(getBareBundleFileName('android'), 'appBundle.android.js')
    assert.equal(getBareBundleFileName('ios'), 'appBundle.ios.js')
    assert.throws(() => getBareBundleFileName('web'))
  })

  it('keeps the Expo version code synchronized with the release version', () => {
    const appJson = JSON.parse(
      fs.readFileSync(new URL('../app.json', import.meta.url), 'utf8')
    ).expo

    assert.equal(
      appJson.android.versionCode,
      resolveVersionCode(undefined, appJson.version)
    )
    const buildProperties = appJson.plugins.find(
      plugin => Array.isArray(plugin) && plugin[0] === 'expo-build-properties'
    )
    assert.equal(buildProperties?.[1]?.android?.usesCleartextTraffic, true)
  })

  it('synchronizes the application ID, namespace, and Kotlin package', () => {
    const buildGradle = [
      'android {',
      "    namespace 'box.most.android'",
      '    defaultConfig {',
      "        applicationId 'box.most.android'",
      '    }',
      '}',
      '',
    ].join('\n')

    const result = applyAndroidPackageConfig(buildGradle, 'most.box')
    assert.match(result, /namespace 'most\.box'/)
    assert.match(result, /applicationId 'most\.box'/)
    assert.equal(
      applyKotlinPackageDeclaration(
        'package box.most.android\n\nclass MainActivity\n',
        'most.box'
      ),
      'package most.box\n\nclass MainActivity\n'
    )
    assert.equal(isStaleAndroidPackage('box.most.android', 'most.box'), true)
    assert.equal(isStaleAndroidPackage('most.box', 'most.box'), false)
  })

  it('updates the minimum SDK in an existing native project', () => {
    const properties =
      'org.gradle.jvmargs=-Xmx3072m\r\nandroid.minSdkVersion=29\r\n'
    const result = applyAndroidMinSdkVersionConfig(properties, 31)

    assert.equal(
      result,
      'org.gradle.jvmargs=-Xmx3072m\r\nandroid.minSdkVersion=31\r\n'
    )
    assert.equal(applyAndroidMinSdkVersionConfig(result, 31), result)
  })

  it('adds a missing minimum SDK property without changing other settings', () => {
    for (const properties of [
      '',
      'android.useAndroidX=true',
      'android.useAndroidX=true\n',
      'android.useAndroidX=true\r\n',
    ]) {
      const result = applyAndroidMinSdkVersionConfig(properties, 31)
      const newline = properties.includes('\r\n') ? '\r\n' : '\n'
      const prefix =
        properties && !properties.endsWith('\n')
          ? `${properties}${newline}`
          : properties
      assert.equal(result, `${prefix}android.minSdkVersion=31${newline}`)
      assert.equal(applyAndroidMinSdkVersionConfig(result, 31), result)
    }
  })

  it('rejects invalid minimum SDK versions', () => {
    for (const version of [0, -1, 31.5, NaN, Infinity, '31', null]) {
      assert.throws(
        () => applyAndroidMinSdkVersionConfig('', version),
        /Invalid Android minimum SDK version/
      )
    }
  })

  it('keeps native build output in a short project-specific directory', () => {
    const buildGradle = [
      'android {',
      '    androidResources {',
      "        ignoreAssetsPattern '!.git'",
      '    }',
      '}',
      '',
    ].join('\n')

    const result = applyExternalNativeBuildConfig(buildGradle)
    assert.match(result, /path "src\/main\/jni\/CMakeLists\.txt"/)
    assert.match(result, /buildStagingDirectory new File/)
    assert.match(result, /mostbox-cxx-/)
    assert.equal(applyExternalNativeBuildConfig(result), result)
  })

  it('removes a release Gradle apply when its script is missing', () => {
    const buildGradle = [
      'android {',
      '}',
      '',
      'apply from: file("../../release.gradle")',
      '',
    ].join('\n')

    assert.strictEqual(
      repairMissingReleaseGradleConfig(buildGradle, false),
      'android {\n}\n\n'
    )
  })

  it('restores the Expo alpha signing config when the script is missing', () => {
    const buildGradle = [
      '    buildTypes {',
      '        release {',
      '            minifyEnabled false',
      '        }',
      '    }',
      '',
    ].join('\n')

    assert.strictEqual(
      repairMissingReleaseGradleConfig(buildGradle, false),
      [
        '    buildTypes {',
        '        release {',
        '            signingConfig signingConfigs.debug',
        '            minifyEnabled false',
        '        }',
        '    }',
        '',
      ].join('\n')
    )
  })

  it('preserves an inline release signing config', () => {
    const buildGradle = [
      '        release {',
      '            signingConfig signingConfigs.release',
      '        }',
      '',
    ].join('\n')

    assert.strictEqual(
      repairMissingReleaseGradleConfig(buildGradle, false),
      buildGradle
    )
  })

  it('preserves the release Gradle apply when its script exists', () => {
    const buildGradle = '\napply from: file("../../release.gradle")\n'
    assert.strictEqual(
      repairMissingReleaseGradleConfig(buildGradle, true),
      buildGradle
    )
  })

  it('uses environment-backed release signing for Google Play builds', () => {
    const buildGradle = [
      'android {',
      '    signingConfigs {',
      '        debug {',
      "            keyAlias 'androiddebugkey'",
      '        }',
      '    }',
      '    buildTypes {',
      '        release {',
      '            signingConfig signingConfigs.debug',
      '            minifyEnabled false',
      '        }',
      '    }',
      '}',
      '',
    ].join('\n')

    const result = applyPlayReleaseSigningConfig(buildGradle)
    assert.match(result, /MOSTBOX_ANDROID_KEYSTORE/)
    assert.match(
      result,
      /release \{\n\s+storeFile file\(mostboxUploadStoreFile\)/
    )
    assert.match(result, /signingConfig signingConfigs\.release/)
    assert.doesNotMatch(
      result.match(/release \{\n\s+signingConfig[^\n]+/)?.[0] || '',
      /signingConfigs\.debug/
    )
  })

  it('restores debug signing after a Google Play build', () => {
    const buildGradle = [
      'android {',
      '    signingConfigs {',
      '        debug {',
      "            keyAlias 'androiddebugkey'",
      '        }',
      '    }',
      '    buildTypes {',
      '        release {',
      '            signingConfig signingConfigs.debug',
      '            minifyEnabled false',
      '        }',
      '    }',
      '}',
      '',
    ].join('\n')

    const playGradle = applyPlayReleaseSigningConfig(buildGradle)
    const restoredGradle = removePlayReleaseSigningConfig(playGradle)

    assert.doesNotMatch(restoredGradle, /mostboxUpload/)
    assert.doesNotMatch(restoredGradle, /signingConfigs\.release/)
    assert.match(restoredGradle, /signingConfig signingConfigs\.debug/)
  })

  it('removes blocked permissions and disables Android backup', () => {
    const manifest = [
      '<manifest xmlns:android="http://schemas.android.com/apk/res/android">',
      '  <uses-permission android:name="android.permission.INTERNET"/>',
      '  <uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32"/>',
      '  <uses-permission android:name="android.permission.SYSTEM_ALERT_WINDOW"/>',
      '  <application android:allowBackup="true" android:label="MostBox">',
      '  </application>',
      '</manifest>',
    ].join('\n')

    const result = applyAndroidManifestPolicy(manifest, {
      allowBackup: false,
      blockedPermissions: [
        'android.permission.READ_EXTERNAL_STORAGE',
        'android.permission.SYSTEM_ALERT_WINDOW',
      ],
      usesCleartextTraffic: true,
    })

    assert.match(result, /android\.permission\.INTERNET/)
    assert.match(
      result,
      /android:name="android\.permission\.READ_EXTERNAL_STORAGE" tools:node="remove"/
    )
    assert.match(
      result,
      /android:name="android\.permission\.SYSTEM_ALERT_WINDOW" tools:node="remove"/
    )
    assert.doesNotMatch(result, /READ_EXTERNAL_STORAGE[^>]*maxSdkVersion/)
    assert.match(result, /android:allowBackup="false"/)
    assert.match(result, /android:usesCleartextTraffic="true"/)
  })

  it('enables a newly declared microphone permission in an existing native project', () => {
    const manifest =
      '<manifest xmlns:android="http://schemas.android.com/apk/res/android"><uses-permission android:name="android.permission.RECORD_AUDIO" tools:node="remove"/><application/></manifest>'
    const config = {
      permissions: ['RECORD_AUDIO', 'READ_EXTERNAL_STORAGE'],
      blockedPermissions: ['android.permission.READ_EXTERNAL_STORAGE'],
    }
    const result = applyAndroidManifestPolicy(manifest, config)
    assert.match(
      result,
      /<uses-permission android:name="android.permission.RECORD_AUDIO"\/>/
    )
    assert.doesNotMatch(result, /RECORD_AUDIO[^>]*tools:node/)
    assert.match(result, /READ_EXTERNAL_STORAGE" tools:node="remove"/)
    assert.equal(applyAndroidManifestPolicy(result, config), result)
  })
})

describe('Android splash screen synchronization', () => {
  it('resolves the expo-splash-screen plugin options', () => {
    assert.equal(resolveSplashPluginProps({ plugins: [] }), null)
    assert.deepEqual(
      resolveSplashPluginProps({
        plugins: [
          'expo-notifications',
          ['expo-splash-screen', { image: './assets/splash-icon.png' }],
        ],
      }),
      { image: './assets/splash-icon.png' }
    )
  })

  it('replaces the native splash theme with the core-splashscreen theme', () => {
    const stylesXml = `<resources xmlns:tools="http://schemas.android.com/tools">
  <style name="AppTheme" parent="Theme.AppCompat.DayNight.NoActionBar">
    <item name="android:statusBarColor">@android:color/transparent</item>
  </style>
  <style name="Theme.App.SplashScreen" parent="AppTheme">
    <item name="android:windowBackground">@drawable/splashscreen_logo</item>
  </style>
</resources>
`
    const result = applySplashStylesXml(stylesXml)
    assert.match(
      result,
      /<style name="Theme\.App\.SplashScreen" parent="Theme\.SplashScreen">/
    )
    assert.match(
      result,
      /name="windowSplashScreenBackground">@color\/splashscreen_background</
    )
    assert.match(
      result,
      /name="windowSplashScreenAnimatedIcon">@drawable\/splashscreen_logo</
    )
    assert.match(result, /name="postSplashScreenTheme">@style\/AppTheme</)
    assert.doesNotMatch(result, /android:windowBackground/)
    assert.match(result, /parent="Theme\.AppCompat\.DayNight\.NoActionBar"/)
    assert.equal(applySplashStylesXml(result), result)
  })

  it('writes the splash background color and resize mode resources', () => {
    const colorsXml = `<resources>
  <color name="splashscreen_background">#FFFFFF</color>
  <color name="iconBackground">#1D1D1F</color>
</resources>
`
    const nextColors = applySplashColorsXml(colorsXml, '#1D1D1F')
    assert.match(
      nextColors,
      /<color name="splashscreen_background">#1D1D1F<\/color>/
    )
    assert.equal((nextColors.match(/splashscreen_background/g) || []).length, 1)

    const stringsXml = `<resources>
  <string name="app_name">墨盒</string>
</resources>
`
    const nextStrings = applySplashStringsXml(stringsXml, 'contain')
    assert.match(
      nextStrings,
      /<string name="expo_splash_screen_resize_mode" translatable="false">contain<\/string>/
    )
    assert.equal(applySplashStringsXml(nextStrings, 'contain'), nextStrings)
  })

  it('registers expo-splash-screen in MainActivity and is idempotent', () => {
    const mainActivity = `package most.people

import expo.modules.ReactActivityDelegateWrapper

class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    // Set the theme to AppTheme BEFORE onCreate to support
    // coloring the background, status bar, and navigation bar.
    // This is required for expo-splash-screen.
    setTheme(R.style.AppTheme);
    super.onCreate(null)
  }
}
`
    const result = applySplashMainActivity(mainActivity)
    assert.match(
      result,
      /import expo\.modules\.splashscreen\.SplashScreenManager/
    )
    assert.match(result, /\/\/ setTheme\(R\.style\.AppTheme\);/)
    assert.match(
      result,
      /SplashScreenManager\.registerOnActivity\(this\)\n\s+super\.onCreate\(null\)/
    )
    assert.equal(applySplashMainActivity(result), result)
  })
})

describe('Android links', () => {
  it('drops a replayed link and keeps a new one, idempotently', () => {
    const mainActivity = `package most.box

import android.os.Build
import android.os.Bundle

class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(null)
  }

  override fun getMainComponentName(): String = "main"
}
`
    const result = applyLinkMainActivity(mainActivity)
    assert.match(result, /import android\.content\.Intent\nimport android\.os/)
    assert.match(
      result,
      /intent = Intent\(Intent\.ACTION_MAIN\)\n {4}\}\n {4}super\.onCreate\(null\)\n {2}\}/
    )
    assert.match(
      result,
      /onNewIntent\(intent: Intent\) \{\n {4}setIntent\(intent\)\n {4}super\.onNewIntent\(intent\)\n {2}\}/
    )
    assert.equal(applyLinkMainActivity(result), result)
    assert.throws(() => applyLinkMainActivity('class MainActivity'))
  })
})

describe('Android splash screen edge cases', () => {
  it('adds splash resources to empty or self-closing resource files', () => {
    for (const source of ['', '<resources/>\n', '<resources />\n']) {
      const colors = applySplashColorsXml(source, '#000000')
      assert.match(
        colors,
        /<resources>\n {2}<color name="splashscreen_background">#000000<\/color>\n<\/resources>/
      )
      assert.equal(applySplashColorsXml(colors, '#000000'), colors)

      const strings = applySplashStringsXml(source, 'contain')
      assert.match(
        strings,
        /<string name="expo_splash_screen_resize_mode" translatable="false">contain<\/string>\n<\/resources>/
      )
    }
    assert.throws(() => applySplashColorsXml('<colors/>', '#000000'))
  })

  it('fails when the SplashScreenManager import cannot be added', () => {
    const mainActivity = `package most.people

class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(null)
  }
}
`
    assert.throws(
      () => applySplashMainActivity(mainActivity),
      /Unable to register expo-splash-screen/
    )
  })

  it('loads the expo-splash-screen plugin helpers used by the sync script', () => {
    const { getAndroidSplashConfig, setSplashImageDrawablesAsync } =
      loadSplashPluginHelpers()
    assert.equal(typeof setSplashImageDrawablesAsync, 'function')

    const appJson = JSON.parse(
      fs.readFileSync(new URL('../app.json', import.meta.url), 'utf8')
    ).expo
    const splash = getAndroidSplashConfig(resolveSplashPluginProps(appJson))
    assert.equal(splash.backgroundColor, '#1D1D1F')
    assert.equal(splash.resizeMode, 'contain')
    assert.equal(splash.xxxhdpi, './assets/splash-icon.png')
  })
})
