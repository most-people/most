import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  findAutoStartViolations,
  parseManifestComponents,
  parseUsesPermissions,
  verifyExcludedPackagePermissions,
  verifyLinkedPackagePermissions,
  verifyNoAutoStartComponents,
  verifyNoScreenCapture,
} from './verify-apk-manifest.mjs'

const attr = (name, indent) =>
  `${' '.repeat(indent)}A: android:name(0x01010003)="${name}" (Raw: "${name}")`

const notificationReceiver = [
  '    E: application (line=20)',
  '      E: receiver (line=235)',
  attr('expo.modules.notifications.service.NotificationsService', 8),
  '        A: android:exported(0x01010010)=(type 0x12)0x0',
  '        E: intent-filter (line=239)',
  '          E: action (line=240)',
  attr('expo.modules.notifications.NOTIFICATION_EVENT', 12),
  '          E: action (line=241)',
  attr('android.intent.action.BOOT_COMPLETED', 12),
  '          E: action (line=242)',
  attr('android.intent.action.MY_PACKAGE_REPLACED', 12),
].join('\r\n')

const inkboxManifest = [
  'N: android=http://schemas.android.com/apk/res/android',
  '  E: manifest (line=2)',
  attr('most.people.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION', 4),
  '    E: application (line=20)',
  '      E: service (line=40)',
  attr('expo.modules.mostbackground.NodeKeepAliveService', 8),
  '      E: receiver (line=50)',
  attr('androidx.profileinstaller.ProfileInstallReceiver', 8),
  '        E: intent-filter (line=55)',
  '          E: action (line=56)',
  attr('androidx.profileinstaller.action.INSTALL_PROFILE', 12),
  '      E: activity (line=60)',
  attr('most.people.MainActivity', 8),
  '        E: intent-filter (line=61)',
  '          E: action (line=62)',
  attr('android.intent.action.MAIN', 12),
].join('\n')

describe('parseManifestComponents', () => {
  it('assigns intent-filter actions to the enclosing component', () => {
    const components = parseManifestComponents(inkboxManifest)
    assert.deepEqual(
      components.map(({ type, name, actions }) => [type, name, actions]),
      [
        ['service', 'expo.modules.mostbackground.NodeKeepAliveService', []],
        [
          'receiver',
          'androidx.profileinstaller.ProfileInstallReceiver',
          ['androidx.profileinstaller.action.INSTALL_PROFILE'],
        ],
        [
          'activity',
          'most.people.MainActivity',
          ['android.intent.action.MAIN'],
        ],
      ]
    )
  })
})

describe('verifyNoAutoStartComponents', () => {
  it('accepts a manifest without boot receivers or push components', () => {
    assert.deepEqual(findAutoStartViolations(inkboxManifest), [])
    verifyNoAutoStartComponents(inkboxManifest)
  })

  it('rejects the expo-notifications boot receiver', () => {
    assert.deepEqual(findAutoStartViolations(notificationReceiver), [
      'receiver expo.modules.notifications.service.NotificationsService (android.intent.action.BOOT_COMPLETED, android.intent.action.MY_PACKAGE_REPLACED)',
    ])
    assert.throws(
      () => verifyNoAutoStartComponents(notificationReceiver),
      /NotificationsService/
    )
  })

  it('rejects push components even without boot actions', () => {
    const manifest = [
      '    E: application (line=20)',
      '      E: service (line=30)',
      attr('com.google.firebase.messaging.FirebaseMessagingService', 8),
      '        E: intent-filter (line=31)',
      '          E: action (line=32)',
      attr('com.google.firebase.MESSAGING_EVENT', 12),
    ].join('\n')
    assert.deepEqual(findAutoStartViolations(manifest), [
      'service com.google.firebase.messaging.FirebaseMessagingService (push component)',
    ])
  })
})

const permissionManifest = [
  '  E: manifest (line=2)',
  '    E: uses-permission (line=10)',
  attr('android.permission.INTERNET', 6),
  '    E: uses-permission (line=11)',
  attr('android.permission.MODIFY_AUDIO_SETTINGS', 6),
  '    E: uses-permission (line=12)',
  attr('android.permission.FOREGROUND_SERVICE_DATA_SYNC', 6),
  '    E: application (line=20)',
  '      E: activity (line=60)',
  attr('most.people.MainActivity', 8),
].join('\n')

it('rejects the screen capture service of react-native-webrtc', () => {
  const service = name =>
    [
      '    E: application (line=20)',
      '      E: service (line=30)',
      attr(name, 8),
    ].join('\n')
  assert.throws(
    () =>
      verifyNoScreenCapture(
        service('com.oney.WebRTCModule.MediaProjectionService')
      ),
    /screen capture/
  )
  assert.doesNotThrow(() =>
    verifyNoScreenCapture(
      service('expo.modules.mostvoicecall.VoiceCallService')
    )
  )
})

describe('excluded module permissions', () => {
  it('reads only uses-permission names', () => {
    assert.deepEqual(parseUsesPermissions(permissionManifest), [
      'android.permission.INTERNET',
      'android.permission.MODIFY_AUDIO_SETTINGS',
      'android.permission.FOREGROUND_SERVICE_DATA_SYNC',
    ])
  })

  it('rejects permissions left behind by excluded modules', () => {
    assert.throws(
      () =>
        verifyExcludedPackagePermissions(permissionManifest, [
          'expo-audio',
          'most-background',
        ]),
      /MODIFY_AUDIO_SETTINGS \(expo-audio is excluded\)[\s\S]*FOREGROUND_SERVICE_DATA_SYNC \(most-background is excluded\)/
    )
  })

  it('rejects a linked module without its permissions', () => {
    const calls = ['expo-audio', 'most-voice-call']
    assert.throws(
      () => verifyLinkedPackagePermissions(permissionManifest, calls),
      /FOREGROUND_SERVICE \(needed by most-background\)/
    )
    assert.doesNotThrow(() =>
      verifyLinkedPackagePermissions(permissionManifest, [
        ...calls,
        'most-background',
      ])
    )
  })

  it('allows permissions of modules that are still linked', () => {
    assert.doesNotThrow(() =>
      verifyExcludedPackagePermissions(permissionManifest, [
        'expo-notifications',
      ])
    )
  })
})
