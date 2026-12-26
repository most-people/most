import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Pause, Volume2 } from 'lucide-react'
import type { ChannelAttachment } from '~/lib/channelApi'
import { getFileSubtype } from '~/lib/filePreview'
import { useI18n } from '~/lib/i18n'
import { getApiRequestHeaders } from '~server/src/utils/api'

/** Larger files stay a card: inline media is read into memory whole. */
export const INLINE_MEDIA_MAX_BYTES = 20 * 1024 * 1024

/** Images and voice up to this size are received without a tap. */
export const AUTO_RECEIVE_MAX_BYTES = 2 * 1024 * 1024

export type InlineMediaKind = 'image' | 'audio'

/** Images and voice/audio clips this node may show in the message itself. */
export function getInlineMediaKind(
  attachment: ChannelAttachment
): InlineMediaKind | null {
  const size = Number(attachment.size)
  if (Number.isFinite(size) && size > INLINE_MEDIA_MAX_BYTES) return null
  const subtype = getFileSubtype(attachment.fileName)
  const kind = subtype === 'file' ? attachment.kind : subtype
  return kind === 'image' || kind === 'audio' ? kind : null
}

// One clip plays at a time, as in the mobile app.
let playingAudio: HTMLAudioElement | null = null

function useLocalMediaUrl(
  cid: string,
  getFileDownloadUrl: (cid: string) => string,
  enabled: boolean,
  reloadKey: string,
  onMissing: () => void
) {
  const [url, setUrl] = useState('')
  const onMissingRef = useRef(onMissing)
  onMissingRef.current = onMissing
  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    let objectUrl = ''
    ;(async () => {
      try {
        // The node serves only content it holds and has checked by CID, so
        // a miss here means "not on this node yet": the card stays.
        const res = await fetch(getFileDownloadUrl(cid), {
          headers: await getApiRequestHeaders(
            'GET',
            `/api/files/${cid}/download`
          ),
          signal: controller.signal,
        })
        if (!res.ok) {
          if (res.status === 404) onMissingRef.current()
          return
        }
        const blob = await res.blob()
        if (controller.signal.aborted) return
        objectUrl = URL.createObjectURL(blob)
        setUrl(objectUrl)
      } catch {
        // Not held, or the node is unreachable: keep showing the card.
      }
    })()
    return () => {
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
      setUrl('')
    }
  }, [cid, enabled, getFileDownloadUrl, reloadKey])
  return url
}

export function VoiceClip({ src }: { src: string }) {
  const { t } = useI18n()
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const [playing, setPlaying] = useState(false)
  const [duration, setDuration] = useState(0)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const audio = new Audio(src)
    audio.preload = 'metadata'
    audioRef.current = audio
    const onMeta = () => {
      if (Number.isFinite(audio.duration)) setDuration(audio.duration)
    }
    const onPlay = () => setPlaying(true)
    const onStop = () => setPlaying(false)
    const onError = () => {
      setPlaying(false)
      setFailed(true)
    }
    audio.addEventListener('loadedmetadata', onMeta)
    audio.addEventListener('durationchange', onMeta)
    audio.addEventListener('play', onPlay)
    audio.addEventListener('pause', onStop)
    audio.addEventListener('ended', onStop)
    audio.addEventListener('error', onError)
    return () => {
      audio.pause()
      if (playingAudio === audio) playingAudio = null
      audio.removeEventListener('loadedmetadata', onMeta)
      audio.removeEventListener('durationchange', onMeta)
      audio.removeEventListener('play', onPlay)
      audio.removeEventListener('pause', onStop)
      audio.removeEventListener('ended', onStop)
      audio.removeEventListener('error', onError)
      audioRef.current = null
    }
  }, [src])

  function toggle() {
    const audio = audioRef.current
    if (!audio) return
    if (!audio.paused) {
      audio.pause()
      return
    }
    if (playingAudio && playingAudio !== audio) playingAudio.pause()
    playingAudio = audio
    if (audio.ended) audio.currentTime = 0
    setFailed(false)
    void audio.play().catch(() => {
      setPlaying(false)
      setFailed(true)
    })
  }

  return (
    <button
      type="button"
      className={`chat-voice-clip ${playing ? 'playing' : ''}`.trim()}
      onClick={toggle}
      aria-label={t(playing ? 'chat.voiceClip.pause' : 'chat.voiceClip.play')}
      title={failed ? t('chat.voiceClip.failed') : undefined}
    >
      {playing ? <Pause size={18} /> : <Volume2 size={18} />}
      <span className="chat-voice-clip-duration">
        {failed ? '!' : duration > 0 ? `${Math.ceil(duration)}″` : '…'}
      </span>
    </button>
  )
}

/**
 * An image or voice attachment already on this node, shown in the message
 * like the mobile app does. Until the node holds it, `fallback` (the
 * attachment card with its receive action) is shown instead.
 */
export function ChatInlineMedia({
  attachment,
  kind,
  enabled,
  reloadKey,
  getFileDownloadUrl,
  onOpenImage,
  onAutoReceive,
  renderBubble,
  fallback,
}: {
  attachment: ChannelAttachment
  kind: InlineMediaKind
  enabled: boolean
  /** Changes when this attachment may have just arrived on the node. */
  reloadKey: string
  getFileDownloadUrl: (cid: string) => string
  onOpenImage: (attachment: ChannelAttachment) => void
  /** Called once when a small one is not on this node yet. */
  onAutoReceive?: (attachment: ChannelAttachment) => void
  /** Wraps the inline media in the right message bubble. */
  renderBubble: (kind: InlineMediaKind, content: ReactNode) => ReactNode
  fallback: ReactNode
}) {
  const { t } = useI18n()
  const autoReceiveTried = useRef(false)
  const url = useLocalMediaUrl(
    attachment.cid,
    getFileDownloadUrl,
    enabled,
    reloadKey,
    () => {
      const size = Number(attachment.size)
      if (
        onAutoReceive &&
        !autoReceiveTried.current &&
        Number.isFinite(size) &&
        size <= AUTO_RECEIVE_MAX_BYTES
      ) {
        autoReceiveTried.current = true
        onAutoReceive(attachment)
      }
    }
  )
  const [imageFailed, setImageFailed] = useState(false)
  useEffect(() => setImageFailed(false), [url])

  if (!url || imageFailed) return <>{fallback}</>

  if (kind === 'audio') {
    return <>{renderBubble('audio', <VoiceClip src={url} />)}</>
  }

  return (
    <>
      {renderBubble(
        'image',
        <button
          type="button"
          className="chat-image-attachment"
          onClick={() => onOpenImage(attachment)}
          aria-label={t('chat.attachment.preview')}
        >
          <img
            src={url}
            alt={attachment.fileName}
            translate="no"
            onError={() => setImageFailed(true)}
          />
        </button>
      )}
    </>
  )
}
