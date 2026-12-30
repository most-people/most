import { Platform } from 'react-native'
import type * as WebRTC from 'react-native-webrtc'
import { NativeModule, requireOptionalNativeModule } from 'expo-modules-core'
import { voiceIceServers } from '../../../../server/src/core/voicePeers.js'
import { getNotificationsModule } from '../../notifications/expoNotifications'
import { PRODUCT_PROFILE } from '../../product/productProfile'

export type VoiceStream = WebRTC.MediaStream

type VoiceCallEvents = {
  tick: () => void
  hangup: () => void
  audio: (event: {
    speaker: boolean
    headset: boolean
    interrupted: boolean
  }) => void
}
declare class VoiceCallModule extends NativeModule<VoiceCallEvents> {
  start(title: string, body: string, hangUpLabel: string): Promise<void>
  stop(): Promise<void>
  setSpeaker(enabled: boolean): void
  resume(): boolean
}

export type VoiceMedia = {
  getMicrophone: () => Promise<VoiceStream>
  createPeer: () => WebRTC.RTCPeerConnection
}

/** Speaker and headset choice; on Android also background microphone and audio focus. */
export const voiceCallService =
  requireOptionalNativeModule<VoiceCallModule>('MostVoiceCall')

/**
 * Android 13+ hides the call's notification, and its hang-up button, without
 * this permission. The call goes on whatever the answer is.
 */
export async function requestCallNotificationPermission() {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 33) return
  await getNotificationsModule()
    ?.requestPermissionsAsync()
    .catch(() => null)
}

let webrtc: typeof WebRTC | null | undefined

// 关闭语音的发行版（墨盒）不打包 WebRTC 原生模块，静态导入会在启动阶段抛错，
// 所以与 expoAudio.ts 一样在运行时解析。
export function getVoiceMedia(): VoiceMedia | null {
  if (webrtc === undefined) {
    webrtc = null
    if (PRODUCT_PROFILE.features.voice) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports -- optional native module, absent in builds without voice
        webrtc = require('react-native-webrtc') as typeof WebRTC
      } catch {
        // This build has no WebRTC.
      }
    }
  }
  const library = webrtc
  if (!library) return null
  return {
    getMicrophone: () =>
      library.mediaDevices.getUserMedia({ audio: true, video: false }),
    createPeer: () =>
      new library.RTCPeerConnection({
        iceServers: voiceIceServers(process.env.EXPO_PUBLIC_STUN_URLS),
      }),
  }
}
