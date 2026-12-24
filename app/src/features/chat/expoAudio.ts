import type * as ExpoAudioModule from 'expo-audio'

export type ExpoAudioApi = typeof ExpoAudioModule

let api: ExpoAudioApi | null | undefined

// 关闭语音的发行版（墨盒）不打包 expo-audio 原生模块；它的 JS 入口在加载时就
// 查找原生模块，静态导入会在启动阶段抛错。所以在运行时解析，未打包时返回 null。
export function getExpoAudio(): ExpoAudioApi | null {
  if (api === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- optional native module, absent in builds without voice
      api = require('expo-audio') as ExpoAudioApi
    } catch {
      api = null
    }
  }
  return api
}
