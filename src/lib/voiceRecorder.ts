/** Same limit as the mobile app. */
export const VOICE_MESSAGE_MAX_MS = 60_000
export const VOICE_MESSAGE_MIN_MS = 500

const VOICE_BITS_PER_SECOND = 64_000

interface VoiceFormat {
  recorderType: string
  mimeType: string
  extension: string
  /** AAC in MP4 plays on every client; an iPhone may not play the others. */
  playsEverywhere: boolean
}

// The extension must read as audio (see getFileSubtype): `.webm` is a video
// there, so Opus in WebM is named `.opus`.
const VOICE_FORMATS: VoiceFormat[] = [
  {
    recorderType: 'audio/mp4;codecs=mp4a.40.2',
    mimeType: 'audio/mp4',
    extension: 'm4a',
    playsEverywhere: true,
  },
  {
    recorderType: 'audio/ogg;codecs=opus',
    mimeType: 'audio/ogg',
    extension: 'ogg',
    playsEverywhere: false,
  },
  {
    recorderType: 'audio/webm;codecs=opus',
    mimeType: 'audio/webm',
    extension: 'opus',
    playsEverywhere: false,
  },
]

export function pickVoiceFormat(isTypeSupported: (type: string) => boolean) {
  return VOICE_FORMATS.find(format => isTypeSupported(format.recorderType))
}

export type VoiceRecorderErrorCode =
  'insecure' | 'unsupported' | 'denied' | 'noMicrophone' | 'tooShort' | 'failed'

export class VoiceRecorderError extends Error {
  code: VoiceRecorderErrorCode

  constructor(code: VoiceRecorderErrorCode) {
    super(code)
    this.name = 'VoiceRecorderError'
    this.code = code
  }
}

export interface VoiceRecording {
  file: File
  durationMs: number
  playsEverywhere: boolean
}

export interface ActiveVoiceRecorder {
  /** Ends the recording; rejects with `tooShort` or `failed`. */
  stop: () => Promise<VoiceRecording>
  /** Drops the recording and releases the microphone. */
  cancel: () => void
}

function getMicrophoneError(error: unknown): VoiceRecorderErrorCode {
  const name = error instanceof Error ? error.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return 'noMicrophone'
  }
  return 'failed'
}

function getVoiceFileName(date: Date, extension: string) {
  const stamp = date.toISOString().slice(0, 19).replace(/[-:]/g, '')
  return `voice-${stamp.replace('T', '-')}.${extension}`
}

/** Asks for the microphone and starts recording at once. */
export async function startVoiceRecorder(): Promise<ActiveVoiceRecorder> {
  // Browsers hide the microphone from pages opened over plain HTTP, such as
  // a node's page on a LAN address.
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new VoiceRecorderError(
      window.isSecureContext ? 'unsupported' : 'insecure'
    )
  }
  const format =
    typeof MediaRecorder === 'undefined'
      ? undefined
      : pickVoiceFormat(type => MediaRecorder.isTypeSupported(type))
  if (!format) throw new VoiceRecorderError('unsupported')

  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    })
  } catch (error) {
    throw new VoiceRecorderError(getMicrophoneError(error))
  }

  const releaseMicrophone = () =>
    stream.getTracks().forEach(track => track.stop())
  const chunks: Blob[] = []
  let recorder: MediaRecorder
  try {
    recorder = new MediaRecorder(stream, {
      mimeType: format.recorderType,
      audioBitsPerSecond: VOICE_BITS_PER_SECOND,
    })
    recorder.addEventListener('dataavailable', event => {
      if (event.data.size) chunks.push(event.data)
    })
    recorder.start()
  } catch {
    releaseMicrophone()
    throw new VoiceRecorderError('failed')
  }
  const startedAt = Date.now()
  let failed = false
  recorder.addEventListener('error', () => {
    failed = true
  })
  // Unplugging the microphone stops the recorder by itself, so the length is
  // taken when it stops, not when the user presses the button.
  const stopped = new Promise<number>(resolve => {
    recorder.addEventListener(
      'stop',
      () => {
        releaseMicrophone()
        resolve(Date.now() - startedAt)
      },
      { once: true }
    )
  })

  return {
    stop: async () => {
      if (recorder.state !== 'inactive') recorder.stop()
      const durationMs = await stopped
      if (failed) throw new VoiceRecorderError('failed')
      if (durationMs < VOICE_MESSAGE_MIN_MS) {
        throw new VoiceRecorderError('tooShort')
      }
      if (chunks.length === 0) throw new VoiceRecorderError('failed')
      return {
        file: new File(
          chunks,
          getVoiceFileName(new Date(startedAt), format.extension),
          { type: format.mimeType }
        ),
        durationMs,
        playsEverywhere: format.playsEverywhere,
      }
    },
    cancel: () => {
      if (recorder.state !== 'inactive') recorder.stop()
      releaseMicrophone()
    },
  }
}
