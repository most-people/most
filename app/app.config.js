import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const projectDir = path.dirname(fileURLToPath(import.meta.url))
const baseConfig = JSON.parse(
  fs.readFileSync(path.join(projectDir, 'app.json'), 'utf8')
).expo
const profiles = JSON.parse(
  fs.readFileSync(path.join(projectDir, 'product-profiles.json'), 'utf8')
)
const requested = String(
  process.env.MOST_PRODUCT || process.env.EXPO_PUBLIC_MOST_PRODUCT || ''
)
  .trim()
  .toLowerCase()
const productId =
  requested === 'inkbox' || requested === 'mohe' || requested === '墨盒'
    ? 'inkbox'
    : 'most'
const profile = profiles[productId]
// 后台音频只用于语音通话。
const { UIBackgroundModes, ...baseInfoPlist } = baseConfig.ios.infoPlist
// 系统弹出本地网络权限时会显示这句说明，名字要与应用一致。
const infoPlist = {
  ...baseInfoPlist,
  NSLocalNetworkUsageDescription:
    baseInfoPlist.NSLocalNetworkUsageDescription.replace(
      'MostBox ',
      productId === 'most' ? 'MostBox ' : profile.appName
    ),
}

export default {
  expo: {
    ...baseConfig,
    name: profile.appName,
    slug: productId === 'most' ? baseConfig.slug : 'mohe',
    scheme: profile.scheme,
    // 关闭语音时不运行 expo-audio 的配置插件：它会直接写入 MODIFY_AUDIO_SETTINGS，
    // 绕过下方 blockedPermissions；iOS 上也会写入麦克风用途说明。
    plugins: (baseConfig.plugins || []).filter(
      plugin =>
        profile.features.voice ||
        (Array.isArray(plugin) ? plugin[0] : plugin) !== 'expo-audio'
    ),
    android: {
      ...baseConfig.android,
      package: profile.androidPackage,
      permissions: (baseConfig.android.permissions || []).filter(
        permission =>
          (profile.features.voice ||
            !String(permission).endsWith('RECORD_AUDIO')) &&
          (profile.features.chat ||
            (!String(permission).endsWith('CAMERA') &&
              !String(permission).endsWith('POST_NOTIFICATIONS')))
      ),
      blockedPermissions: [
        ...(baseConfig.android.blockedPermissions || []),
        ...(!profile.features.voice
          ? [
              'android.permission.RECORD_AUDIO',
              'android.permission.MODIFY_AUDIO_SETTINGS',
              'android.permission.FOREGROUND_SERVICE_MICROPHONE',
            ]
          : []),
        ...(!profile.features.backgroundSeeding
          ? [
              'android.permission.FOREGROUND_SERVICE',
              'android.permission.FOREGROUND_SERVICE_DATA_SYNC',
            ]
          : []),
        ...(!profile.features.chat ? ['android.permission.CAMERA'] : []),
        ...(!profile.features.chat
          ? [
              'android.permission.POST_NOTIFICATIONS',
              'com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE',
            ]
          : []),
      ],
    },
    ios: {
      ...baseConfig.ios,
      bundleIdentifier: profile.iosBundleIdentifier,
      infoPlist: profile.features.voice
        ? { ...infoPlist, UIBackgroundModes }
        : infoPlist,
    },
    extra: {
      ...baseConfig.extra,
      product: productId,
    },
  },
}
