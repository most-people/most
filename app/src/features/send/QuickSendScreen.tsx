// Quick send (docs/protocol/v2/chat.md §8.4): text and files between the
// devices signed in to one account, like a file transfer assistant.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as Clipboard from 'expo-clipboard'
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import {
  Copy,
  Download,
  File,
  Paperclip,
  Send,
  Trash2,
} from 'lucide-react-native'
import { useI18n, type MessageKey } from '../../i18n'
import type {
  QuickSendItem,
  QuickSendInput,
  QuickSendPage,
} from '../../mobileCore/types'
import { formatAttachmentSize } from '../chat/attachmentModel'
import { useMostBoxTheme, type MostBoxTheme } from '../../ui/theme'
import { getGlassSurfaceStyle } from '../../ui/components'
import { useFeedback } from '../../ui/feedback'

type QuickSendScreenProps = {
  /** Why quick send cannot be used here, or null when it can. */
  blockedReason: MessageKey | null
  /** Opens the sign-in panel; shown when the user is signed out. */
  onSignIn?: () => void
  /** Changes when items change on this device or arrive from another. */
  revision: number
  textEnabled: boolean
  load: (options?: { before?: string | null }) => Promise<QuickSendPage>
  post: (input: QuickSendInput) => Promise<unknown>
  remove: (id: string) => Promise<void>
  /** Picks and publishes a file; resolves to its CID, or null if cancelled. */
  pickFile: () => Promise<string | null>
  /** Opens a held file, or starts the usual receive flow for one not held. */
  openFile: (item: QuickSendItem) => void
}

function formatTime(sentAt: number, locale: string) {
  const date = new Date(sentAt)
  const sameDay = new Date().toDateString() === date.toDateString()
  return sameDay
    ? date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleString(locale, {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
}

export function QuickSendScreen({
  blockedReason,
  onSignIn,
  revision,
  textEnabled,
  load,
  post,
  remove,
  pickFile,
  openFile,
}: QuickSendScreenProps) {
  const { t, locale } = useI18n()
  const { alert, toast } = useFeedback()
  const theme = useMostBoxTheme()
  const styles = useMemo(() => createStyles(theme), [theme])
  // Where this screen starts on screen: it sits below the app header, and
  // the keyboard avoiding view needs that distance to size itself.
  const frameRef = useRef<View>(null)
  const [top, setTop] = useState(0)
  const [items, setItems] = useState<QuickSendItem[]>([])
  const [nextBefore, setNextBefore] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState('')
  const scrollRef = useRef<ScrollView>(null)
  const stickToEnd = useRef(true)
  // Follow new items only while the user is at the bottom. Judged when the
  // user's own scroll ends: layout and scrollToEnd also report scrolls.
  // Android drops a scrollToEnd made before the new content is laid out,
  // so it waits a frame.
  const followNewItems = () => {
    if (!stickToEnd.current) return
    requestAnimationFrame(() =>
      scrollRef.current?.scrollToEnd({ animated: false })
    )
  }
  const followIfAtEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent
    stickToEnd.current =
      contentSize.height - contentOffset.y - layoutMeasurement.height < 48
  }

  const fail = useCallback(
    (error: unknown) =>
      toast(
        error instanceof Error ? error.message : t('quickSend.failed'),
        'error'
      ),
    [t, toast]
  )

  // Reloads the newest page; earlier pages the user opened stay loaded.
  const refresh = useCallback(async () => {
    const page = await load()
    setItems(current => {
      // The newest page holds everything: take it as is, so items deleted
      // on any device go away. Otherwise keep the earlier pages loaded.
      const oldest = page.items[0]
      const kept =
        oldest && page.nextBefore
          ? current.filter(
              item =>
                item.sentAt < oldest.sentAt ||
                (item.sentAt === oldest.sentAt && item.id < oldest.id)
            )
          : []
      if (kept.length === 0) setNextBefore(page.nextBefore)
      return [...kept, ...page.items]
    })
  }, [load])

  useEffect(() => {
    if (blockedReason) return
    refresh().catch(fail)
  }, [blockedReason, refresh, revision, fail])

  const loadEarlier = async () => {
    if (!nextBefore) return
    setBusy('earlier')
    stickToEnd.current = false
    try {
      const page = await load({ before: nextBefore })
      setItems(current => [...page.items, ...current])
      setNextBefore(page.nextBefore)
    } catch (error) {
      fail(error)
    } finally {
      setBusy('')
    }
  }

  const run = async (key: string, action: () => Promise<void>) => {
    setBusy(key)
    stickToEnd.current = true
    try {
      await action()
      await refresh()
    } catch (error) {
      fail(error)
    } finally {
      setBusy('')
    }
  }

  const sendText = () =>
    run('text', async () => {
      await post({ text })
      setText('')
    })

  const sendFile = () =>
    run('file', async () => {
      const cid = await pickFile()
      if (cid) await post({ cid })
    })

  const confirmDelete = (item: QuickSendItem) =>
    alert(t('quickSend.delete'), t('quickSend.deleteConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('quickSend.delete'),
        style: 'destructive',
        onPress: () =>
          void run(`delete:${item.id}`, async () => {
            await remove(item.id)
            setItems(current => current.filter(entry => entry.id !== item.id))
          }),
      },
    ])

  if (blockedReason) {
    return (
      <View style={styles.blocked}>
        <Text style={styles.hint}>{t(blockedReason)}</Text>
        {blockedReason === 'quickSend.signedOut' && onSignIn ? (
          <Pressable
            accessibilityRole="button"
            onPress={onSignIn}
            style={({ pressed }) => [
              styles.signIn,
              pressed ? styles.disabled : null,
            ]}
          >
            <Text style={styles.signInText}>{t('node.account.signIn')}</Text>
          </Pressable>
        ) : null}
      </View>
    )
  }

  return (
    <View
      ref={frameRef}
      onLayout={() =>
        frameRef.current?.measureInWindow((_x, y) => setTop(Math.max(0, y)))
      }
      style={styles.page}
    >
      {/* Keeps the composer above the keyboard. */}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={top}
        style={styles.page}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          onScrollEndDrag={followIfAtEnd}
          onMomentumScrollEnd={followIfAtEnd}
          onContentSizeChange={followNewItems}
          onLayout={followNewItems}
        >
          {nextBefore ? (
            <Pressable
              accessibilityRole="button"
              disabled={busy === 'earlier'}
              onPress={loadEarlier}
              style={styles.earlier}
            >
              <Text style={styles.earlierText}>
                {t('quickSend.loadEarlier')}
              </Text>
            </Pressable>
          ) : null}
          {items.length === 0 ? (
            <Text style={styles.hint}>{t('quickSend.empty')}</Text>
          ) : null}
          {items.map(item => (
            <View
              key={item.id}
              style={[styles.row, item.mine ? styles.rowMine : null]}
            >
              <Text style={styles.meta}>
                {item.mine
                  ? t('quickSend.thisDevice')
                  : t(`quickSend.from.${item.from.platform}` as MessageKey)}
                {' · '}
                {formatTime(item.sentAt, locale)}
              </Text>
              <View
                style={[styles.bubble, item.mine ? styles.bubbleMine : null]}
              >
                {item.type === 'text' ? (
                  <Text selectable style={styles.text}>
                    {item.text}
                  </Text>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => openFile(item)}
                    style={styles.file}
                  >
                    <File color={theme.colors.textSecondary} size={22} />
                    <View style={styles.fileBody}>
                      <Text numberOfLines={2} style={styles.text}>
                        {item.fileName}
                      </Text>
                      <Text style={styles.meta}>
                        {formatAttachmentSize(item.size || 0)}
                        {' · '}
                        {item.localAvailable
                          ? t('quickSend.open')
                          : item.receiving
                            ? t('quickSend.receiving')
                            : t('quickSend.receive')}
                      </Text>
                    </View>
                    {item.receiving ? (
                      <ActivityIndicator color={theme.colors.textSecondary} />
                    ) : item.localAvailable ? null : (
                      <Download color={theme.colors.textSecondary} size={18} />
                    )}
                  </Pressable>
                )}
              </View>
              <View style={[styles.actions, item.mine ? styles.rowMine : null]}>
                {item.type === 'text' ? (
                  <Pressable
                    accessibilityLabel={t('quickSend.copy')}
                    accessibilityRole="button"
                    hitSlop={8}
                    onPress={async () => {
                      await Clipboard.setStringAsync(item.text || '')
                      toast(t('quickSend.copied'), 'success')
                    }}
                  >
                    <Copy color={theme.colors.textMuted} size={16} />
                  </Pressable>
                ) : null}
                <Pressable
                  accessibilityLabel={t('quickSend.delete')}
                  accessibilityRole="button"
                  disabled={busy === `delete:${item.id}`}
                  hitSlop={8}
                  onPress={() => confirmDelete(item)}
                >
                  <Trash2 color={theme.colors.textMuted} size={16} />
                </Pressable>
              </View>
            </View>
          ))}
        </ScrollView>

        <View style={styles.composer}>
          <Pressable
            accessibilityLabel={t('quickSend.attach')}
            accessibilityRole="button"
            disabled={Boolean(busy)}
            onPress={sendFile}
            style={styles.iconButton}
          >
            {busy === 'file' ? (
              <ActivityIndicator color={theme.colors.text} />
            ) : (
              <Paperclip color={theme.colors.text} size={20} />
            )}
          </Pressable>
          {textEnabled ? (
            <>
              <TextInput
                maxLength={4000}
                multiline
                onChangeText={setText}
                placeholder={t('quickSend.placeholder')}
                placeholderTextColor={theme.colors.textMuted}
                style={styles.input}
                value={text}
              />
              <Pressable
                accessibilityLabel={t('quickSend.send')}
                accessibilityRole="button"
                disabled={Boolean(busy) || !text.trim()}
                onPress={sendText}
                style={[
                  styles.iconButton,
                  styles.sendButton,
                  !text.trim() ? styles.disabled : null,
                ]}
              >
                <Send color={theme.colors.onAccent} size={18} />
              </Pressable>
            </>
          ) : (
            <Text style={[styles.hint, styles.fileOnly]}>
              {t('quickSend.attach')}
            </Text>
          )}
        </View>
      </KeyboardAvoidingView>
    </View>
  )
}

function createStyles(theme: MostBoxTheme) {
  const { colors, radii } = theme
  return StyleSheet.create({
    page: { flex: 1 },
    blocked: { alignItems: 'center', gap: 16, padding: 24 },
    signIn: {
      backgroundColor: colors.accent,
      borderRadius: radii.full,
      paddingHorizontal: 28,
      paddingVertical: 10,
    },
    signInText: { color: colors.onAccent, fontSize: 15, fontWeight: '600' },
    list: { gap: 14, padding: 16, paddingBottom: 24 },
    hint: {
      color: colors.textSecondary,
      fontSize: 13,
      lineHeight: 19,
      textAlign: 'center',
    },
    earlier: { alignSelf: 'center', paddingVertical: 6 },
    earlierText: { color: colors.accent, fontSize: 13, fontWeight: '600' },
    row: { alignItems: 'flex-start', gap: 4 },
    rowMine: { alignItems: 'flex-end' },
    meta: { color: colors.textMuted, fontSize: 12 },
    bubble: {
      ...getGlassSurfaceStyle(theme, 'subtle'),
      maxWidth: '86%',
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    bubbleMine: { backgroundColor: colors.accentSoft },
    text: { color: colors.text, fontSize: 15, lineHeight: 21 },
    file: { alignItems: 'center', flexDirection: 'row', gap: 10 },
    fileBody: { flexShrink: 1, gap: 2 },
    actions: { flexDirection: 'row', gap: 16, paddingHorizontal: 4 },
    composer: {
      alignItems: 'flex-end',
      borderTopColor: colors.border,
      borderTopWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
      gap: 8,
      padding: 10,
    },
    input: {
      backgroundColor: colors.glassSubtle,
      borderColor: colors.border,
      borderRadius: radii.medium,
      borderWidth: 1,
      color: colors.text,
      flex: 1,
      fontSize: 15,
      maxHeight: 120,
      minHeight: 40,
      paddingHorizontal: 12,
      paddingVertical: 9,
    },
    iconButton: {
      alignItems: 'center',
      borderRadius: radii.full,
      height: 40,
      justifyContent: 'center',
      width: 40,
    },
    sendButton: { backgroundColor: colors.accent },
    disabled: { opacity: 0.4 },
    fileOnly: { alignSelf: 'center', flex: 1, textAlign: 'left' },
  })
}
