import { useRef } from 'react'
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native'

/**
 * Keeps the middle of the visible part in place when zooming. The content
 * only has its new size once `onContentSizeChange` is called, so the move
 * waits for that.
 */
export function useZoomScroll(
  axis: 'x' | 'y',
  zoom: number,
  visible: number,
  scrollTo: (offset: number) => void
) {
  const offset = useRef(0)
  const shownZoom = useRef(zoom)
  return {
    onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      // Shrinking content can scroll by itself before it is moved here.
      if (shownZoom.current === zoom)
        offset.current = event.nativeEvent.contentOffset[axis]
    },
    onContentSizeChange: () => {
      if (shownZoom.current === zoom) return
      const middle = offset.current + visible / 2
      const next = Math.max(
        0,
        (middle * zoom) / shownZoom.current - visible / 2
      )
      shownZoom.current = zoom
      offset.current = next
      scrollTo(next)
    },
    scrollEventThrottle: 16,
  }
}
