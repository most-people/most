import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  FlatList,
  Image,
  PixelRatio,
  StyleSheet,
  View,
} from 'react-native'
import { requireOptionalNativeModule } from 'expo-modules-core'
import { useZoomScroll } from './useZoomScroll'
import { ZoomView } from './ZoomView'

export type PdfPreviewProps = {
  uri: string
  fileName: string
  onFailed: () => void
}

type PageSize = { width: number; height: number }
type NativePdfPreview = {
  open: (uri: string) => Promise<PageSize[]>
  /** Returns an image file of the page. */
  renderPage: (uri: string, index: number, width: number) => Promise<string>
  close: () => Promise<void>
}

const MAX_RENDER_WIDTH = 2400
// Relative to the width, so that zooming scales the whole document alike.
const PAGE_GAP = 0.02

const nativePdf =
  requireOptionalNativeModule<NativePdfPreview>('MostPdfPreview')

export function PdfPreview({ uri, onFailed }: PdfPreviewProps) {
  const [pages, setPages] = useState<PageSize[] | null>(null)
  const onFailedRef = useRef(onFailed)
  onFailedRef.current = onFailed

  useEffect(() => {
    let active = true
    setPages(null)
    Promise.resolve(nativePdf?.open(uri))
      .then(sizes => {
        if (!active) return
        if (sizes?.length) setPages(sizes)
        else onFailedRef.current()
      })
      .catch(() => {
        if (active) onFailedRef.current()
      })
    return () => {
      active = false
      void nativePdf?.close().catch(() => {})
    }
  }, [uri])

  if (!pages) return <ActivityIndicator style={styles.loading} />
  return (
    <ZoomView>
      {size => <PdfPages {...size} pages={pages} uri={uri} />}
    </ZoomView>
  )
}

function PdfPages({
  uri,
  pages,
  width,
  height,
  zoom,
}: {
  uri: string
  pages: PageSize[]
  width: number
  height: number
  zoom: number
}) {
  const listRef = useRef<FlatList<PageSize>>(null)
  const zoomScroll = useZoomScroll('y', zoom, height, offset =>
    listRef.current?.scrollToOffset({ offset, animated: false })
  )
  const layouts = useMemo(() => {
    let offset = 0
    return pages.map((page, index) => {
      const length = (width * page.height) / page.width + width * PAGE_GAP
      const layout = { index, length, offset }
      offset += length
      return layout
    })
  }, [pages, width])
  return (
    <FlatList
      {...zoomScroll}
      data={pages}
      getItemLayout={(_pages, index) => layouts[index]}
      initialNumToRender={2}
      keyExtractor={(_page, index) => String(index)}
      maxToRenderPerBatch={2}
      ref={listRef}
      renderItem={({ item, index }) => (
        <PdfPage
          height={(width * item.height) / item.width}
          index={index}
          uri={uri}
          width={width}
        />
      )}
      style={{ height, width }}
      windowSize={5}
    />
  )
}

function PdfPage({
  uri,
  index,
  width,
  height,
}: {
  uri: string
  index: number
  width: number
  height: number
}) {
  const [image, setImage] = useState('')
  const pixels = Math.min(
    MAX_RENDER_WIDTH,
    PixelRatio.getPixelSizeForLayoutSize(width)
  )
  useEffect(() => {
    let active = true
    void nativePdf
      ?.renderPage(uri, index, pixels)
      .then(result => {
        if (active) setImage(result)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [uri, index, pixels])
  return (
    <View
      style={[styles.page, { height, marginBottom: width * PAGE_GAP, width }]}
    >
      {image ? (
        <Image
          fadeDuration={0}
          source={{ uri: image }}
          style={{ height, width }}
        />
      ) : (
        <ActivityIndicator />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  loading: { flex: 1 },
  page: {
    alignItems: 'center',
    backgroundColor: '#ffffff',
    justifyContent: 'center',
  },
})
