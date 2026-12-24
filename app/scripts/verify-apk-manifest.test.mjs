import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  findAutoStartViolations,
  parseManifestComponents,
  verifyNoAutoStartComponents,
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
