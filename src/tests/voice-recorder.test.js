import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const { outputFiles } = await build({
  entryPoints: [
    fileURLToPath(new URL('../lib/voiceRecorder.ts', import.meta.url)),
  ],
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
  logLevel: 'silent',
})
const { pickVoiceFormat, startVoiceRecorder } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`
)

const AAC = 'audio/mp4;codecs=mp4a.40.2'
const OGG = 'audio/ogg;codecs=opus'
const WEBM = 'audio/webm;codecs=opus'
const realNow = Date.now
let now
let supported
let tracks
let getUserMedia
let recorders

class FakeMediaRecorder extends EventTarget {
  static isTypeSupported = type => supported.includes(type)
  state = 'inactive'
  data = new Blob(['audio'])
  constructor(stream, options) {
    super()
    this.options = options
    recorders.push(this)
  }
  start() {
    this.state = 'recording'
  }
  stop() {
    this.state = 'inactive'
    queueMicrotask(() => {
      const event = new Event('dataavailable')
      event.data = this.data
      this.dispatchEvent(event)
      this.dispatchEvent(new Event('stop'))
    })
  }
}

function defineGlobal(name, value) {
  Object.defineProperty(globalThis, name, {
    value,
    configurable: true,
    writable: true,
  })
}

const realNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')

beforeEach(() => {
  now = 1_800_000_000_000
  Date.now = () => now
  supported = [AAC, WEBM]
  recorders = []
  tracks = [
    {
      stopped: false,
      stop() {
        this.stopped = true
      },
    },
  ]
  getUserMedia = async () => ({ getTracks: () => tracks })
  defineGlobal('navigator', {
    mediaDevices: { getUserMedia: options => getUserMedia(options) },
  })
  defineGlobal('window', { isSecureContext: true })
  defineGlobal('MediaRecorder', FakeMediaRecorder)
})

afterEach(() => {
  Date.now = realNow
  Object.defineProperty(globalThis, 'navigator', realNavigator)
  delete globalThis.window
  delete globalThis.MediaRecorder
})

test('prefers AAC and never names a recording like a video', () => {
  const pick = types => pickVoiceFormat(type => types.includes(type))
  assert.deepEqual(
    [
      pick([WEBM, OGG, AAC]),
      pick([WEBM, OGG]),
      pick([WEBM]),
      pick(['video/webm']),
    ].map(format => format && [format.extension, format.playsEverywhere]),
    [['m4a', true], ['ogg', false], ['opus', false], undefined]
  )
})

test('returns an audio file and releases the microphone', async () => {
  const recorder = await startVoiceRecorder()
  now += 2400
  const recording = await recorder.stop()
  assert.match(recording.file.name, /^voice-\d{8}-\d{6}\.m4a$/)
  assert.equal(recording.file.type, 'audio/mp4')
  assert.equal(await recording.file.text(), 'audio')
  assert.equal(recording.durationMs, 2400)
  assert.equal(recorders[0].options.mimeType, AAC)
  assert.equal(tracks[0].stopped, true)
})

test('rejects a recording that is too short or empty', async () => {
  const short = await startVoiceRecorder()
  now += 499
  await assert.rejects(short.stop(), { code: 'tooShort' })
  assert.equal(tracks[0].stopped, true)

  const empty = await startVoiceRecorder()
  recorders[1].data = new Blob([])
  now += 2000
  await assert.rejects(empty.stop(), { code: 'failed' })
})

test('keeps what was recorded when the microphone is unplugged', async () => {
  const recorder = await startVoiceRecorder()
  now += 3000
  recorders[0].stop()
  await new Promise(resolve => setImmediate(resolve))
  now += 60_000
  assert.equal((await recorder.stop()).durationMs, 3000)
})

test('cancelling releases the microphone', async () => {
  const recorder = await startVoiceRecorder()
  recorder.cancel()
  assert.equal(recorders[0].state, 'inactive')
  assert.equal(tracks[0].stopped, true)
})

test('says why the microphone cannot be used', async () => {
  for (const [name, code] of [
    ['NotAllowedError', 'denied'],
    ['NotFoundError', 'noMicrophone'],
    ['NotReadableError', 'failed'],
  ]) {
    getUserMedia = async () => {
      throw new DOMException('', name)
    }
    await assert.rejects(startVoiceRecorder(), { code })
  }

  supported = []
  let asked = false
  getUserMedia = async () => {
    asked = true
  }
  await assert.rejects(startVoiceRecorder(), { code: 'unsupported' })
  assert.equal(asked, false)

  defineGlobal('navigator', {})
  globalThis.window.isSecureContext = false
  await assert.rejects(startVoiceRecorder(), { code: 'insecure' })
})
