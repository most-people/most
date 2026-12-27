import { verifySignedEnvelope } from './chatSignaturesV2.js'
import { checkVoiceFrame } from './voiceRouting.js'

export {
  VOICE_FRAME_LIMIT,
  VoiceRoutes,
  voiceEvent,
  voiceFrame,
} from './voiceRouting.js'

export function voiceFrameError(frame, options) {
  return checkVoiceFrame(verifySignedEnvelope, frame, options)
}
