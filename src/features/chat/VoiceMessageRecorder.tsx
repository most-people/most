import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Loader, Square, Trash2 } from 'lucide-react'
import { VoiceClip } from '~/features/chat/ChatInlineMedia'
import { useI18n, type MessageKey } from '~/lib/i18n'
import {
  VOICE_MESSAGE_MAX_MS,
  VoiceRecorderError,
  startVoiceRecorder,
  type ActiveVoiceRecorder,
  type VoiceRecorderErrorCode,
  type VoiceRecording,
} from '~/lib/voiceRecorder'

const ERROR_MESSAGES: Record<VoiceRecorderErrorCode, MessageKey> = {
  insecure: 'chat.voiceMessage.insecure',
  unsupported: 'chat.voiceMessage.unsupported',
  denied: 'chat.voiceMessage.denied',
  noMicrophone: 'chat.voiceMessage.noMicrophone',
  tooShort: 'chat.voiceMessage.tooShort',
  failed: 'chat.voiceMessage.failed',
}

function formatDuration(durationMs: number) {
  const seconds = Math.floor(durationMs / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

interface VoiceMessageRecorderProps {
  /** A voice call started: end the recording and keep it for review. */
  interrupted: boolean
  /** Resolves to whether the message was sent; a failed one stays here. */
  onSend: (file: File) => Promise<boolean>
  onError: (messageKey: MessageKey) => void
  onClose: () => void
}

/**
 * Takes the place of the message input while a voice message is recorded and
 * reviewed. Recording starts on mount; unmounting drops it.
 */
export function VoiceMessageRecorder({
  interrupted,
  onSend,
  onError,
  onClose,
}: VoiceMessageRecorderProps) {
  const { t } = useI18n()
  const [recorder, setRecorder] = useState<ActiveVoiceRecorder | null>(null)
  const [recording, setRecording] = useState<VoiceRecording | null>(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [elapsedMs, setElapsedMs] = useState(0)
  const [stopping, setStopping] = useState(false)
  const [sending, setSending] = useState(false)
  const mountedRef = useRef(false)
  const callbacksRef = useRef({ onError, onClose })
  callbacksRef.current = { onError, onClose }

  function fail(error: unknown) {
    const code = error instanceof VoiceRecorderError ? error.code : 'failed'
    callbacksRef.current.onError(ERROR_MESSAGES[code])
    callbacksRef.current.onClose()
  }

  useEffect(() => {
    let cancelled = false
    let active: ActiveVoiceRecorder | null = null
    mountedRef.current = true
    startVoiceRecorder().then(
      started => {
        if (cancelled) {
          started.cancel()
          return
        }
        active = started
        setRecorder(started)
      },
      error => {
        if (!cancelled) fail(error)
      }
    )
    return () => {
      cancelled = true
      mountedRef.current = false
      active?.cancel()
    }
  }, [])

  async function stop() {
    if (!recorder || stopping) return
    setStopping(true)
    try {
      const result = await recorder.stop()
      if (mountedRef.current) setRecording(result)
    } catch (error) {
      if (mountedRef.current) fail(error)
    }
  }
  const stopRef = useRef(stop)
  stopRef.current = stop

  useEffect(() => {
    if (!recorder || stopping) return
    const startedAt = Date.now()
    const timer = window.setInterval(() => {
      const elapsed = Date.now() - startedAt
      setElapsedMs(elapsed)
      if (elapsed >= VOICE_MESSAGE_MAX_MS) void stopRef.current()
    }, 200)
    return () => window.clearInterval(timer)
  }, [recorder, stopping])

  useEffect(() => {
    if (interrupted && recorder) void stopRef.current()
  }, [interrupted, recorder])

  useEffect(() => {
    if (!recording) return
    const url = URL.createObjectURL(recording.file)
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [recording])

  async function send() {
    if (!recording || sending) return
    setSending(true)
    const sent = await onSend(recording.file)
    if (!mountedRef.current) return
    setSending(false)
    if (sent) onClose()
  }

  return (
    <div className="chat-voice-recorder">
      <button
        type="button"
        className="btn btn-circle chat-tool-btn"
        onClick={onClose}
        disabled={sending}
        aria-label={t('chat.voiceMessage.discard')}
        title={t('chat.voiceMessage.discard')}
      >
        <Trash2 size={18} />
      </button>
      <div className="chat-voice-recorder-body">
        {recording && previewUrl ? (
          <>
            <VoiceClip src={previewUrl} />
            {!recording.playsEverywhere && (
              <span className="chat-voice-recorder-note">
                {t('chat.voiceMessage.formatNote')}
              </span>
            )}
          </>
        ) : (
          <>
            <span className="chat-voice-recorder-status" role="status">
              {recorder && <span className="chat-voice-recorder-dot" />}
              {t(
                recorder
                  ? 'chat.voiceMessage.recording'
                  : 'chat.voiceMessage.preparing'
              )}
            </span>
            <span className="chat-voice-recorder-time">
              {formatDuration(elapsedMs)} /{' '}
              {formatDuration(VOICE_MESSAGE_MAX_MS)}
            </span>
          </>
        )}
      </div>
      {recording ? (
        <button
          type="button"
          className="btn btn-circle btn-primary send-btn"
          onClick={() => void send()}
          disabled={sending}
          aria-busy={sending}
          aria-label={t('chat.voiceMessage.send')}
          title={t('chat.voiceMessage.send')}
        >
          {sending ? (
            <Loader size={18} className="ui-spinner" />
          ) : (
            <ArrowRight size={18} />
          )}
        </button>
      ) : (
        <button
          type="button"
          className="btn btn-circle btn-primary send-btn"
          onClick={() => void stop()}
          disabled={!recorder || stopping}
          aria-label={t('chat.voiceMessage.stop')}
          title={t('chat.voiceMessage.stop')}
        >
          <Square size={16} />
        </button>
      )}
    </div>
  )
}
