import { useRef, useState, type ReactNode } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { ZoomIn, ZoomOut } from 'lucide-react-native'
import { useI18n } from '../../i18n'
import { IconButton } from '../../ui/components'
import { useMostBoxTheme } from '../../ui/theme'
import { useZoomScroll } from './useZoomScroll'

const ZOOM_LEVELS = [1, 1.5, 2, 3, 4]

type ZoomViewProps = {
  /** `width` grows with the zoom, `height` is that of the visible area. */
  children: (size: { width: number; height: number; zoom: number }) => ReactNode
}

/** Scrolls sideways when zoomed in; the content scrolls up and down. */
export function ZoomView({ children }: ZoomViewProps) {
  const { t } = useI18n()
  const theme = useMostBoxTheme()
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [level, setLevel] = useState(0)
  const zoom = ZOOM_LEVELS[level]
  const scrollRef = useRef<ScrollView>(null)
  const zoomScroll = useZoomScroll('x', zoom, size.width, x =>
    scrollRef.current?.scrollTo({ x, animated: false })
  )
  return (
    <View style={styles.root}>
      <View
        onLayout={({ nativeEvent: { layout } }) =>
          setSize({ width: layout.width, height: layout.height })
        }
        style={styles.root}
      >
        {size.width > 0 ? (
          <ScrollView
            {...zoomScroll}
            horizontal
            ref={scrollRef}
            scrollEnabled={zoom > 1}
          >
            {children({
              width: size.width * zoom,
              height: size.height,
              zoom,
            })}
          </ScrollView>
        ) : null}
      </View>
      <View style={styles.controls}>
        <IconButton
          accessibilityLabel={t('files.preview.zoomOut')}
          disabled={level === 0}
          onPress={() => setLevel(level - 1)}
        >
          <ZoomOut size={18} color={theme.colors.accent} />
        </IconButton>
        <Text style={[styles.zoom, { color: theme.colors.textSecondary }]}>
          {Math.round(zoom * 100)}%
        </Text>
        <IconButton
          accessibilityLabel={t('files.preview.zoomIn')}
          disabled={level === ZOOM_LEVELS.length - 1}
          onPress={() => setLevel(level + 1)}
        >
          <ZoomIn size={18} color={theme.colors.accent} />
        </IconButton>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, minHeight: 0 },
  controls: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'center',
    paddingVertical: 8,
  },
  zoom: { fontSize: 13, minWidth: 48, textAlign: 'center' },
})
