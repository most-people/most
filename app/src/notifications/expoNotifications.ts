import { AppState } from 'react-native'
import type * as ExpoNotificationsModule from 'expo-notifications'

type NotificationsApi = typeof ExpoNotificationsModule

let api: NotificationsApi | null | undefined
let handlerInstalled = false

// 墨盒发行版不打包 expo-notifications，原生模块缺席时静态导入会在启动阶段抛错。
// 因此所有调用点都在运行时解析模块，未打包时退化为空实现。
export function getNotificationsModule(): NotificationsApi | null {
  if (api === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- optional native module, absent in the Inkbox build
      api = require('expo-notifications') as NotificationsApi
    } catch {
      api = null
    }
  }
  if (!api || handlerInstalled) return api

  handlerInstalled = true
  api.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: AppState.currentState !== 'active',
      shouldShowList: AppState.currentState !== 'active',
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  })
  return api
}
