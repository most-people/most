import { useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { ExternalLink, Save, X } from 'lucide-react-native'
import { useI18n, type MessageKey } from '../../i18n'
import { ModalSafeAreaView } from '../../ui/AppSafeAreaProvider'
import { IconButton, MostButton } from '../../ui/components'
import { FeedbackModalHost } from '../../ui/feedback'
import {
  darkTheme,
  lightTheme,
  type MostBoxTheme,
  useMostBoxTheme,
} from '../../ui/theme'
import {
  DocxPreviewLimitError,
  MAX_DOCX_BYTES,
  readDocxPreview,
  type DocxBlock,
} from './docxPreview'
import { MediaPreview } from './MediaPreview'
import { PdfPreview } from './PdfPreview'
import { getPreviewKind, type PreviewKind } from './previewModel'
import { readFileBytes } from './readFileBytes'
import {
  decodeUnknownFileText,
  MAX_TEXT_PREVIEW_BYTES,
  splitTextPreview,
  trimPartialCharacter,
} from './textPreview'
import { useZoomScroll } from './useZoomScroll'
import { ZoomView } from './ZoomView'

export type FilePreviewFile = { cid: string; fileName: string }

type FilePreviewProps = {
  file: FilePreviewFile | null
  busy: boolean
  /** Resolves to a file this app can read, checked against the CID. */
  loadUri: () => Promise<string>
  onClose: () => void
  /** Native only: hands the file to another app. */
  onOpenExternally?: () => void
  onSave: () => void
}

type Content =
  | { kind: Exclude<PreviewKind, 'text' | 'docx' | 'unknown'>; uri: string }
  | { kind: 'text'; chunks: string[]; truncated: boolean }
  | { kind: 'docx'; blocks: DocxBlock[] }

export function FilePreview({ file, onClose, ...props }: FilePreviewProps) {
  return (
    <Modal
      animationType="fade"
      onRequestClose={onClose}
      transparent={Platform.OS === 'web'}
      visible={Boolean(file)}
    >
      {file ? (
        <PreviewPanel key={file.cid} file={file} onClose={onClose} {...props} />
      ) : null}
      <FeedbackModalHost />
    </Modal>
  )
}

async function loadContent(
  fileName: string,
  uri: string
): Promise<Content | MessageKey> {
  const kind = getPreviewKind(fileName)
  if (kind === 'docx') {
    const { bytes, size } = await readFileBytes(uri, MAX_DOCX_BYTES)
    if (size > MAX_DOCX_BYTES) return 'files.preview.tooLarge'
    try {
      return { kind, blocks: await readDocxPreview(bytes) }
    } catch (error) {
      return error instanceof DocxPreviewLimitError
        ? 'files.preview.tooLarge'
        : 'app.file.unsupported'
    }
  }
  if (kind === 'text' || kind === 'unknown') {
    const { bytes, size } = await readFileBytes(uri, MAX_TEXT_PREVIEW_BYTES)
    const truncated = size > bytes.length
    const whole = truncated ? trimPartialCharacter(bytes) : bytes
    const text =
      kind === 'text'
        ? new TextDecoder().decode(whole)
        : decodeUnknownFileText(whole)
    if (text === null) return 'app.file.unsupported'
    return { kind: 'text', chunks: splitTextPreview(text), truncated }
  }
  return { kind, uri }
}

function PreviewPanel({
  file,
  busy,
  loadUri,
  onClose,
  onOpenExternally,
  onSave,
}: Omit<FilePreviewProps, 'file'> & { file: FilePreviewFile }) {
  const { t } = useI18n()
  const theme = useMostBoxTheme()
  const styles = previewStyles[theme.mode]
  const [content, setContent] = useState<Content | null>(null)
  const [problem, setProblem] = useState<MessageKey | null>(null)
  const loadUriRef = useRef(loadUri)

  useEffect(() => {
    let active = true
    loadUriRef
      .current()
      .then(uri => (active ? loadContent(file.fileName, uri) : null))
      .then(result => {
        if (!active || !result) return
        if (typeof result === 'string') setProblem(result)
        else setContent(result)
      })
      .catch(() => {
        if (active) setProblem('app.file.previewFailed')
      })
    return () => {
      active = false
    }
  }, [file.fileName])

  const unsupported = () => setProblem('app.file.unsupported')
  return (
    <View style={styles.overlay}>
      <ModalSafeAreaView style={styles.safeArea}>
        <View style={styles.panel}>
          <View style={styles.header}>
            <Text
              accessibilityRole="header"
              numberOfLines={1}
              style={styles.title}
            >
              {file.fileName}
            </Text>
            <IconButton
              accessibilityLabel={t('common.save')}
              disabled={busy || (!content && !problem)}
              onPress={onSave}
              variant="ghost"
            >
              <Save size={19} color={theme.colors.accent} />
            </IconButton>
            {onOpenExternally ? (
              <IconButton
                accessibilityLabel={t('files.preview.openExternally')}
                disabled={busy || (!content && !problem)}
                onPress={onOpenExternally}
                variant="ghost"
              >
                <ExternalLink size={19} color={theme.colors.accent} />
              </IconButton>
            ) : null}
            <IconButton
              accessibilityLabel={t('common.close')}
              onPress={onClose}
              variant="ghost"
            >
              <X size={20} color={theme.colors.textSecondary} />
            </IconButton>
          </View>
          {problem ? (
            <View style={styles.status}>
              <Text style={styles.statusText}>{t(problem)}</Text>
              {onOpenExternally ? (
                <MostButton disabled={busy} onPress={onOpenExternally}>
                  {t('files.preview.openExternally')}
                </MostButton>
              ) : null}
            </View>
          ) : content ? (
            renderContent(content)
          ) : (
            <View accessibilityLiveRegion="polite" style={styles.status}>
              <ActivityIndicator color={theme.colors.accent} />
              <Text style={styles.statusText}>
                {t('app.file.previewLoading')}
              </Text>
            </View>
          )}
        </View>
      </ModalSafeAreaView>
    </View>
  )

  function renderContent(shown: Content) {
    if (shown.kind === 'image') {
      return (
        <ZoomView>
          {size => (
            <ImagePage
              {...size}
              label={file.fileName}
              onError={unsupported}
              uri={shown.uri}
            />
          )}
        </ZoomView>
      )
    }
    if (shown.kind === 'video' || shown.kind === 'audio') {
      return (
        <MediaPreview
          audio={shown.kind === 'audio'}
          onFailed={unsupported}
          uri={shown.uri}
        />
      )
    }
    if (shown.kind === 'pdf') {
      return (
        <PdfPreview
          fileName={file.fileName}
          onFailed={unsupported}
          uri={shown.uri}
        />
      )
    }
    if (shown.kind === 'docx') {
      return (
        <FlatList
          contentContainerStyle={styles.document}
          data={shown.blocks}
          keyExtractor={(_block, index) => String(index)}
          renderItem={({ item }) => <DocxBlockView block={item} />}
          style={styles.body}
        />
      )
    }
    if (shown.kind !== 'text') return null
    const empty = shown.chunks.length === 1 && !shown.chunks[0]
    return (
      <FlatList
        contentContainerStyle={styles.document}
        data={shown.chunks}
        keyExtractor={(_chunk, index) => String(index)}
        ListFooterComponent={
          shown.truncated || empty ? (
            <Text style={styles.statusText}>
              {t(empty ? 'files.preview.empty' : 'files.preview.truncated')}
            </Text>
          ) : null
        }
        renderItem={({ item }) => (
          <Text selectable style={styles.code}>
            {item}
          </Text>
        )}
        style={styles.body}
      />
    )
  }
}

function ImagePage({
  uri,
  label,
  width,
  height,
  zoom,
  onError,
}: {
  uri: string
  label: string
  width: number
  height: number
  zoom: number
  onError: () => void
}) {
  const scrollRef = useRef<ScrollView>(null)
  const zoomScroll = useZoomScroll('y', zoom, height, y =>
    scrollRef.current?.scrollTo({ y, animated: false })
  )
  return (
    <ScrollView {...zoomScroll} ref={scrollRef} style={{ height, width }}>
      <Image
        accessibilityLabel={label}
        onError={onError}
        resizeMode="contain"
        source={{ uri }}
        style={{ height: height * zoom, width }}
      />
    </ScrollView>
  )
}

function DocxBlockView({ block }: { block: DocxBlock }) {
  const theme = useMostBoxTheme()
  const styles = previewStyles[theme.mode]
  const [ratio, setRatio] = useState(4 / 3)
  if (block.type === 'image') {
    return (
      <Image
        onLoad={({ nativeEvent }) => {
          // A browser reports no size here.
          const source = nativeEvent.source
          if (source?.width && source.height)
            setRatio(source.width / source.height)
        }}
        resizeMode="contain"
        source={{ uri: block.uri }}
        style={[styles.documentImage, { aspectRatio: ratio }]}
      />
    )
  }
  if (block.type === 'table') {
    return (
      <View style={styles.table}>
        {block.rows.map((row, rowIndex) => (
          <View key={rowIndex} style={styles.row}>
            {row.map((cell, index) => (
              <View key={index} style={[styles.cell, { flex: cell.span }]}>
                {cell.blocks.map((item, blockIndex) => (
                  <DocxBlockView block={item} key={blockIndex} />
                ))}
              </View>
            ))}
          </View>
        ))}
      </View>
    )
  }
  return (
    <Text selectable style={styles.paragraph}>
      {block.runs.map((run, index) => (
        <Text
          key={index}
          style={[run.bold && styles.bold, run.italic && styles.italic]}
        >
          {run.text}
        </Text>
      ))}
    </Text>
  )
}

function createStyles(theme: MostBoxTheme) {
  const { colors, radii } = theme
  const web = Platform.OS === 'web'
  return StyleSheet.create({
    overlay: {
      backgroundColor: web ? 'rgba(10, 12, 18, 0.72)' : colors.background,
      flex: 1,
      padding: web ? 12 : 0,
    },
    safeArea: { flex: 1 },
    panel: {
      alignSelf: 'center',
      backgroundColor: colors.background,
      borderColor: colors.border,
      borderRadius: web ? radii.small : 0,
      borderWidth: web ? 1 : 0,
      flex: 1,
      maxWidth: 960,
      overflow: 'hidden',
      width: '100%',
    },
    header: {
      alignItems: 'center',
      borderBottomWidth: 1,
      borderColor: colors.border,
      flexDirection: 'row',
      minHeight: 56,
      paddingHorizontal: 12,
    },
    title: {
      color: colors.text,
      flex: 1,
      fontSize: 16,
      fontWeight: '700',
      marginRight: 8,
    },
    status: {
      alignItems: 'center',
      flex: 1,
      gap: 16,
      justifyContent: 'center',
      padding: 24,
    },
    statusText: {
      color: colors.textSecondary,
      fontSize: 14,
      textAlign: 'center',
    },
    body: { flex: 1 },
    document: { padding: 16, paddingBottom: 32 },
    code: {
      color: colors.text,
      fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
      fontSize: 13,
      lineHeight: 20,
    },
    paragraph: {
      color: colors.text,
      fontSize: 15,
      lineHeight: 24,
      marginBottom: 6,
    },
    bold: { fontWeight: '700' },
    italic: { fontStyle: 'italic' },
    documentImage: { marginVertical: 8, width: '100%' },
    table: {
      borderColor: colors.border,
      borderLeftWidth: 1,
      borderTopWidth: 1,
      marginVertical: 8,
    },
    row: { flexDirection: 'row' },
    cell: {
      borderBottomWidth: 1,
      borderColor: colors.border,
      borderRightWidth: 1,
      minWidth: 0,
      padding: 6,
    },
  })
}

const previewStyles = {
  light: createStyles(lightTheme),
  dark: createStyles(darkTheme),
}
