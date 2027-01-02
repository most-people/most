import { useEffect, useRef } from 'react'
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import { useEvent } from 'expo'
import { useVideoPlayer, VideoView } from 'expo-video'
import { Music, Pause, Play } from 'lucide-react-native'
import { useI18n } from '../../i18n'
import { IconButton } from '../../ui/components'
import { useMostBoxTheme } from '../../ui/theme'
import { formatPlaybackTime } from './previewModel'

type MediaPreviewProps = {
  uri: string
  audio: boolean
  onFailed: () => void
}

/** Plays video and audio; expo-audio is left out of builds without voice. */
export function MediaPreview({ uri, audio, onFailed }: MediaPreviewProps) {
  const { t } = useI18n()
  const theme = useMostBoxTheme()
  const player = useVideoPlayer(uri, created => {
    created.timeUpdateEventInterval = 0.5
    created.play()
  })
  const { status } = useEvent(player, 'statusChange', { status: player.status })
  const { isPlaying } = useEvent(player, 'playingChange', {
    isPlaying: player.playing,
  })
  const time = useEvent(player, 'timeUpdate')
  const onFailedRef = useRef(onFailed)
  onFailedRef.current = onFailed
  useEffect(() => {
    if (status === 'error') onFailedRef.current()
  }, [status])

  if (!audio) {
    return <VideoView player={player} style={styles.video} />
  }

  const duration = player.duration || 0
  const position = Math.min(time?.currentTime || 0, duration)
  const toggle = () => {
    if (isPlaying) {
      player.pause()
      return
    }
    if (duration > 0 && position >= duration - 0.5) player.currentTime = 0
    player.play()
  }
  return (
    <View style={styles.audio}>
      {/* In a browser only a mounted view makes a sound. */}
      {Platform.OS === 'web' ? (
        <VideoView
          nativeControls={false}
          player={player}
          style={styles.hidden}
        />
      ) : null}
      <Music size={56} color={theme.colors.accent} />
      <IconButton
        accessibilityLabel={t(
          isPlaying ? 'files.preview.pause' : 'files.preview.play'
        )}
        onPress={toggle}
      >
        {isPlaying ? (
          <Pause size={20} color={theme.colors.accent} />
        ) : (
          <Play size={20} color={theme.colors.accent} />
        )}
      </IconButton>
      <SeekBar
        color={theme.colors.accent}
        label={t('files.preview.seek')}
        onSeek={ratio => {
          player.currentTime = ratio * duration
        }}
        ratio={duration > 0 ? position / duration : 0}
        trackColor={theme.colors.accentSoft}
      />
      <Text style={{ color: theme.colors.textSecondary }}>
        {formatPlaybackTime(position)} / {formatPlaybackTime(duration)}
      </Text>
    </View>
  )
}

function SeekBar({
  ratio,
  color,
  trackColor,
  label,
  onSeek,
}: {
  ratio: number
  color: string
  trackColor: string
  label: string
  onSeek: (ratio: number) => void
}) {
  const width = useRef(0)
  const percent = Math.round(Math.max(0, Math.min(1, ratio)) * 100)
  return (
    <Pressable
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      accessibilityLabel={label}
      accessibilityRole="adjustable"
      aria-valuemax={100}
      aria-valuemin={0}
      aria-valuenow={percent}
      onAccessibilityAction={({ nativeEvent }) => {
        const step = nativeEvent.actionName === 'increment' ? 0.1 : -0.1
        onSeek(Math.max(0, Math.min(1, ratio + step)))
      }}
      onLayout={event => {
        width.current = event.nativeEvent.layout.width
      }}
      onPress={({ nativeEvent }) => {
        // A browser gives the plain click event, which has offsetX.
        const { locationX, offsetX } = nativeEvent as {
          locationX?: number
          offsetX?: number
        }
        const x = locationX ?? offsetX
        if (x === undefined || width.current <= 0) return
        onSeek(Math.max(0, Math.min(1, x / width.current)))
      }}
      style={styles.seek}
    >
      <View
        pointerEvents="none"
        style={[styles.track, { backgroundColor: trackColor }]}
      >
        <View
          style={[
            styles.progress,
            { backgroundColor: color, width: `${percent}%` },
          ]}
        />
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  video: { backgroundColor: '#000000', flex: 1, width: '100%' },
  audio: {
    alignItems: 'center',
    flex: 1,
    gap: 20,
    justifyContent: 'center',
    padding: 24,
  },
  hidden: { height: 1, opacity: 0, position: 'absolute', width: 1 },
  seek: {
    height: 44,
    justifyContent: 'center',
    maxWidth: 480,
    width: '100%',
  },
  track: { borderRadius: 3, height: 6, overflow: 'hidden' },
  progress: { height: 6 },
})
