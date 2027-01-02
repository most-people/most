// Quick send (docs/protocol/v2/chat.md §8.4): text and files between the
// devices signed in to one account. Looks and works like a chat.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as Clipboard from 'expo-clipboard'
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import {
  Camera,
  Copy,
  Download,
  FileText,
  Globe,
  Image as ImageIcon,
  Laptop,
  Plus,
  Share2,
  Smartphone,
  Trash2,
} from 'lucide-react-native'
import { useI18n, type MessageKey } from '../../i18n'
import type {
  MobileCoreSnapshot,
  MobileHolding,
  MostBoxMobileCore,
  QuickSendItem,
  QuickSendInput,
  QuickSendPage,
} from '../../mobileCore/types'
import { PRODUCT_PROFILE } from '../../product/productProfile'
import {
  formatAttachmentSize,
  getAttachmentState,
  isFindingSender,
} from '../chat/attachmentModel'
import { BubbleMenu } from '../chat/BubbleMenu'
import type { Rect } from '../chat/bubbleMenuPosition'
import { ChatImagePreview } from '../chat/ChatImagePreview'
import { messageStyles } from '../chat/messageStyles'
import { useMostBoxTheme, type MostBoxTheme } from '../../ui/theme'
import { BottomSheetCard, MostButton, MostTextInput } from '../../ui/components'
import { FeedbackModalHost, useFeedback } from '../../ui/feedback'
import { isPreviewableImage, startsTimeGroup } from './quickSendModel'

export type QuickSendSource = 'file' | 'photos' | 'camera'

type QuickSendScreenProps = {
  /** False while another tab is shown. */
  active: boolean
  /** Why quick send cannot be used here, or null when it can. */
  blockedReason: MessageKey | null
  client: MostBoxMobileCore
  /** A remote node sends no event for new items: read the list at intervals. */
  remote: boolean
  /** False while the node is starting or reconnecting. */
  ready: boolean
  snapshot: MobileCoreSnapshot
  /** Opens the sign-in panel; shown when the user is signed out. */
  onSignIn?: () => void
  /** Changes when items change on this device or arrive from another. */
  revision: number
  textEnabled: boolean
  load: (options?: { before?: string | null }) => Promise<QuickSendPage>
  post: (input: QuickSendInput) => Promise<unknown>
  remove: (id: string) => Promise<void>
  /**
   * Picks and publishes a file; resolves to its CID, or null if cancelled.
   * `onPicked` tells the name as soon as it is known.
   */
  pickFile: (
    source: QuickSendSource,
    onPicked: (fileName: string) => void
  ) => Promise<string | null>
  onOpenFile: (holding: MobileHolding) => void
  onSaveFile: (holding: MobileHolding) => void
  onShareFile: (holding: MobileHolding) => void
  /** Downloads a file this device does not hold; progress is in transfers. */
  onReceiveFile: (item: QuickSendItem) => void
}

const DEVICE_ICONS = {
  android: Smartphone,
  ios: Smartphone,
  windows: Laptop,
  macos: Laptop,
  linux: Laptop,
  web: Globe,
}

const EMPTY_DRAFT_HEIGHT = 42
const REMOTE_POLL_MS = 3000

export function QuickSendScreen({
  active,
  blockedReason: blockedByApp,
  client,
  remote,
  ready,
  snapshot,
  onSignIn,
  revision,
  textEnabled,
  load,
  post,
  remove,
  pickFile,
  onOpenFile,
  onSaveFile,
  onShareFile,
  onReceiveFile,
}: QuickSendScreenProps) {
  const { t, formatMessageTime } = useI18n()
  const { alert, toast } = useFeedback()
  const theme = useMostBoxTheme()
  const [draftHeight, setDraftHeight] = useState(EMPTY_DRAFT_HEIGHT)
  const chat = useMemo(
    () => messageStyles(theme, draftHeight),
    [theme, draftHeight]
  )
  const styles = useMemo(() => createStyles(theme), [theme])
  // Where this screen starts on screen: it sits below the app header, and
  // the keyboard avoiding view needs that distance to size itself.
  const frameRef = useRef<View>(null)
  const [top, setTop] = useState(0)
  const [items, setItems] = useState<QuickSendItem[]>([])
  const [loaded, setLoaded] = useState(false)
  // The remote node is from before quick send.
  const [unsupported, setUnsupported] = useState(false)
  const blockedReason =
    blockedByApp || (unsupported ? 'quickSend.unavailable' : null)
  // Numbers the reads, so a slow older answer never replaces a newer one.
  const reads = useRef({ started: 0, shown: 0 })
  const [nextBefore, setNextBefore] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState('')
  const [preparing, setPreparing] = useState('')
  const [sheetOpen, setSheetOpen] = useState(false)
  // iOS cannot open the photo picker before the sheet is gone.
  const afterSheetRef = useRef<(() => void) | null>(null)
  const [menu, setMenu] = useState<{
    item: QuickSendItem
    bubble: Rect
  } | null>(null)
  const listRef = useRef<FlatList<QuickSendItem>>(null)
  const listFrameRef = useRef<View>(null)
  const bubbleRefs = useRef(new Map<string, View>())
  const [nearLatest, setNearLatest] = useState(true)
  const newestFirst = useMemo(() => [...items].reverse(), [items])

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
    const read = ++reads.current.started
    const page = await load()
    if (read < reads.current.shown) return
    reads.current.shown = read
    setLoaded(true)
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
    if (blockedReason || remote) return
    refresh().catch(fail)
  }, [blockedReason, remote, refresh, revision, fail])

  // `load` changes on every render of the app, which must not restart polling.
  const pollRef = useRef({ refresh, fail })
  useEffect(() => {
    pollRef.current = { refresh, fail }
  }, [refresh, fail])

  const polling = remote && ready && active && !blockedReason
  useEffect(() => {
    if (!polling) return
    let stopped = false
    let waiting = false
    let failed = false
    const tick = async () => {
      if (waiting || AppState.currentState !== 'active') return
      waiting = true
      try {
        await pollRef.current.refresh()
        failed = false
      } catch (error) {
        if (stopped) return
        if ((error as { code?: string }).code === 'HTTP_404') {
          setUnsupported(true)
        } else if (!failed) {
          // Say it once, not every few seconds.
          failed = true
          pollRef.current.fail(error)
        }
      } finally {
        waiting = false
      }
    }
    void tick()
    const timer = setInterval(() => void tick(), REMOTE_POLL_MS)
    const subscription = AppState.addEventListener('change', () => void tick())
    return () => {
      stopped = true
      clearInterval(timer)
      subscription.remove()
    }
  }, [polling])

  // Back closes the open menu first.
  useEffect(() => {
    if (!menu || Platform.OS !== 'android') return
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        setMenu(null)
        return true
      }
    )
    return () => subscription.remove()
  }, [menu])

  const toLatest = () =>
    listRef.current?.scrollToOffset({ offset: 0, animated: false })

  const loadEarlier = async () => {
    if (!nextBefore) return
    setBusy('earlier')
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

  const sendText = async () => {
    const sending = text
    if (busy || !sending.trim()) return
    setBusy('text')
    setText('')
    setDraftHeight(EMPTY_DRAFT_HEIGHT)
    try {
      await post({ text: sending })
      await refresh()
      toLatest()
    } catch (error) {
      setText(current => current || sending)
      fail(error)
    } finally {
      setBusy('')
    }
  }

  const sendFile = async (source: QuickSendSource) => {
    setBusy('file')
    try {
      const cid = await pickFile(source, name => {
        setPreparing(name)
        toLatest()
      })
      if (!cid) return
      await post({ cid })
      await refresh()
      toLatest()
    } catch (error) {
      fail(error)
    } finally {
      setPreparing('')
      setBusy('')
    }
  }

  const pickAfterSheet = (source: QuickSendSource) => {
    const pick = () => void sendFile(source)
    if (Platform.OS === 'ios') afterSheetRef.current = pick
    setSheetOpen(false)
    if (Platform.OS !== 'ios') pick()
  }

  const confirmDelete = (item: QuickSendItem) =>
    alert(t('quickSend.delete'), t('quickSend.deleteConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('quickSend.delete'),
        style: 'destructive',
        onPress: () =>
          void remove(item.id)
            .then(() => {
              setItems(current => current.filter(entry => entry.id !== item.id))
              return refresh()
            })
            .catch(fail),
      },
    ])

  const showMenu = (item: QuickSendItem) => {
    const bubble = bubbleRefs.current.get(item.id)
    const frame = listFrameRef.current
    if (!bubble || !frame) return
    frame.measureInWindow((frameX, frameY) =>
      bubble.measureInWindow((x, y, width, height) =>
        setMenu({
          item,
          bubble: { x: x - frameX, y: y - frameY, width, height },
        })
      )
    )
  }

  const fileState = (item: QuickSendItem) =>
    getAttachmentState(item.cid || '', snapshot.holdings, snapshot.transfers)

  const menuItems = (item: QuickSendItem) => {
    const holding = item.type === 'file' ? fileState(item).holding : undefined
    return [
      ...(item.type === 'text'
        ? [
            {
              key: 'copy',
              label: t('common.copy'),
              icon: (color: string) => <Copy size={20} color={color} />,
              onPress: () =>
                void Clipboard.setStringAsync(item.text || '')
                  .then(() => toast(t('quickSend.copied'), 'success'))
                  .catch(fail),
            },
          ]
        : []),
      ...(holding
        ? [
            {
              key: 'save',
              label: t('common.save'),
              icon: (color: string) => <Download size={20} color={color} />,
              onPress: () => onSaveFile(holding),
            },
            {
              key: 'share',
              label: t('common.share'),
              icon: (color: string) => <Share2 size={20} color={color} />,
              onPress: () => onShareFile(holding),
            },
          ]
        : []),
      {
        key: 'delete',
        label: t('quickSend.delete'),
        icon: (color: string) => <Trash2 size={20} color={color} />,
        onPress: () => confirmDelete(item),
      },
    ]
  }

  if (blockedReason) {
    return (
      <View style={styles.blocked}>
        <Text style={styles.hint}>{t(blockedReason)}</Text>
        {blockedReason === 'quickSend.signedOut' && onSignIn ? (
          <MostButton onPress={onSignIn} variant="primary">
            {t('node.account.signIn')}
          </MostButton>
        ) : null}
      </View>
    )
  }

  const renderFileCard = (
    name: string,
    details: string,
    action: string,
    waiting: boolean
  ) => (
    <>
      <View style={chat.fileInfo}>
        <Text numberOfLines={2} style={chat.attachmentName}>
          {name}
        </Text>
        {details ? <Text style={chat.attachmentDetails}>{details}</Text> : null}
        {action ? <Text style={chat.attachmentAction}>{action}</Text> : null}
      </View>
      <View style={chat.fileIcon}>
        {waiting ? (
          <ActivityIndicator color={theme.colors.accent} />
        ) : isPreviewableImage(name) ? (
          <ImageIcon size={30} color={theme.colors.textSecondary} />
        ) : (
          <FileText size={30} color={theme.colors.textSecondary} />
        )}
      </View>
    </>
  )

  const renderItem = (item: QuickSendItem, older?: QuickSendItem) => {
    const { mine } = item
    const DeviceIcon = DEVICE_ICONS[item.from.platform] || Smartphone
    const name = item.fileName || ''
    const state = item.type === 'file' ? fileState(item) : null
    const image = state?.holding && isPreviewableImage(name)
    const running = state?.status === 'running' || item.receiving === true
    const action =
      !state || state.holding
        ? ''
        : running
          ? isFindingSender(state.transfer)
            ? t('chat.findingSender')
            : t('chat.receivingAttachment', {
                progress: Math.round(state.transfer?.progress || 0),
              })
          : t(
              state.status === 'failed'
                ? 'chat.retryAttachment'
                : 'chat.receiveAttachment'
            )
    return (
      <View>
        {startsTimeGroup(item, older) ? (
          <Text style={chat.timestamp}>{formatMessageTime(item.sentAt)}</Text>
        ) : null}
        <View style={[chat.messageRow, mine ? chat.messageRowMine : null]}>
          <View style={styles.device}>
            <DeviceIcon size={22} color={theme.colors.textSecondary} />
          </View>
          <View style={[chat.messageBody, mine ? chat.messageBodyMine : null]}>
            {mine ? null : (
              <Text numberOfLines={1} style={chat.author}>
                {t(`quickSend.from.${item.from.platform}` as MessageKey)}
              </Text>
            )}
            <Pressable
              ref={node => {
                if (node) bubbleRefs.current.set(item.id, node)
                else bubbleRefs.current.delete(item.id)
              }}
              accessible={!state}
              onLongPress={() => showMenu(item)}
              style={[
                chat.message,
                mine ? chat.messageMine : null,
                state && !image ? chat.fileMessage : null,
                image ? chat.imageMessage : null,
              ]}
            >
              {image ? null : (
                <View
                  style={[
                    chat.bubbleTail,
                    mine ? chat.bubbleTailMine : chat.bubbleTailOther,
                    state
                      ? mine
                        ? chat.fileTailMine
                        : chat.fileTailOther
                      : null,
                  ]}
                />
              )}
              {state?.holding && image ? (
                <ChatImagePreview
                  client={client}
                  cid={state.holding.cid}
                  fileName={name}
                  active={active}
                  onLongPress={() => showMenu(item)}
                  onSave={() => onSaveFile(state.holding)}
                  onOpen={() => onOpenFile(state.holding)}
                />
              ) : state ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${name}, ${action || t('chat.openAttachment')}`}
                  disabled={running && !state.holding}
                  onPress={() =>
                    state.holding
                      ? onOpenFile(state.holding)
                      : onReceiveFile(item)
                  }
                  onLongPress={() => showMenu(item)}
                  style={chat.attachmentButton}
                >
                  {renderFileCard(
                    name,
                    formatAttachmentSize(item.size || 0),
                    action,
                    running && !state.holding
                  )}
                </Pressable>
              ) : (
                <Text
                  style={[chat.content, mine ? chat.messageMineText : null]}
                >
                  {item.text}
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      </View>
    )
  }

  const sources: Array<{
    source: QuickSendSource
    label: MessageKey
    Icon: typeof FileText
  }> = [
    { source: 'photos', label: 'chat.photosAction', Icon: ImageIcon },
    // Products without chat do not ask for the camera.
    ...(PRODUCT_PROFILE.features.chat
      ? [
          {
            source: 'camera' as const,
            label: 'chat.cameraAction' as const,
            Icon: Camera,
          },
        ]
      : []),
    { source: 'file', label: 'chat.fileAction', Icon: FileText },
  ]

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
        <View ref={listFrameRef} collapsable={false} style={styles.page}>
          {loaded && items.length === 0 && !preparing ? (
            <Text style={[styles.hint, styles.empty]}>
              {t('quickSend.empty')}
            </Text>
          ) : null}
          <FlatList
            ref={listRef}
            inverted
            data={newestFirst}
            keyExtractor={item => item.id}
            keyboardShouldPersistTaps="handled"
            maintainVisibleContentPosition={{
              minIndexForVisible: 0,
              autoscrollToTopThreshold: 80,
            }}
            onScroll={event =>
              setNearLatest(event.nativeEvent.contentOffset.y < 80)
            }
            scrollEventThrottle={100}
            onContentSizeChange={() => {
              if (nearLatest) toLatest()
            }}
            // Inverted: the header is at the bottom, the footer at the top.
            ListHeaderComponent={
              preparing ? (
                <View style={[chat.messageRow, chat.messageRowMine]}>
                  <View
                    style={[
                      chat.message,
                      chat.fileMessage,
                      chat.attachmentButton,
                    ]}
                  >
                    {renderFileCard(
                      preparing,
                      '',
                      t('quickSend.preparing'),
                      true
                    )}
                  </View>
                </View>
              ) : null
            }
            ListFooterComponent={
              nextBefore ? (
                <MostButton
                  disabled={busy === 'earlier'}
                  onPress={() => void loadEarlier()}
                  variant="ghost"
                >
                  {t('quickSend.loadEarlier')}
                </MostButton>
              ) : null
            }
            contentContainerStyle={chat.messages}
            renderItem={({ item, index }) =>
              renderItem(item, newestFirst[index + 1])
            }
          />
          {menu ? (
            <BubbleMenu
              bubble={menu.bubble}
              items={menuItems(menu.item)}
              onClose={() => setMenu(null)}
            />
          ) : null}
        </View>

        <View style={chat.composer}>
          {textEnabled ? (
            <MostTextInput
              accessibilityLabel={t('quickSend.placeholder')}
              maxLength={4000}
              multiline
              numberOfLines={1}
              onChangeText={setText}
              onContentSizeChange={event =>
                setDraftHeight(
                  Math.max(
                    EMPTY_DRAFT_HEIGHT,
                    Math.min(
                      240,
                      Math.ceil(event.nativeEvent.contentSize.height) + 2
                    )
                  )
                )
              }
              onFocus={toLatest}
              placeholder={t('quickSend.placeholder')}
              scrollEnabled={draftHeight >= 240}
              style={chat.draft}
              value={text}
            />
          ) : (
            <Text style={[styles.hint, styles.fileOnly]}>
              {t('quickSend.attach')}
            </Text>
          )}
          {textEnabled && text.length > 0 ? (
            <Pressable
              accessibilityLabel={t('quickSend.send')}
              accessibilityRole="button"
              disabled={Boolean(busy) || !text.trim()}
              onPress={() => void sendText()}
              style={[
                chat.sendButton,
                busy || !text.trim() ? chat.disabled : null,
              ]}
            >
              <Text style={chat.sendLabel}>{t('chat.sendShort')}</Text>
            </Pressable>
          ) : (
            <Pressable
              accessibilityLabel={t('quickSend.attach')}
              accessibilityRole="button"
              disabled={Boolean(busy)}
              onPress={() => {
                Keyboard.dismiss()
                setSheetOpen(true)
              }}
              style={[
                chat.composerIconButton,
                busy === 'file' ? chat.disabled : null,
              ]}
            >
              <Plus size={23} color={theme.colors.text} />
            </Pressable>
          )}
        </View>
      </KeyboardAvoidingView>

      <Modal
        animationType="slide"
        onDismiss={() => {
          const pick = afterSheetRef.current
          afterSheetRef.current = null
          pick?.()
        }}
        onRequestClose={() => setSheetOpen(false)}
        transparent
        visible={sheetOpen && active}
      >
        <View style={chat.sheetOverlay}>
          <Pressable
            accessibilityLabel={t('common.close')}
            accessibilityRole="button"
            onPress={() => setSheetOpen(false)}
            style={chat.sheetBackdrop}
          />
          <BottomSheetCard style={chat.sheetCard}>
            <Text style={chat.sheetTitle}>{t('quickSend.attach')}</Text>
            <View style={chat.actionOptions}>
              {sources.map(({ source, label, Icon }) => (
                <Pressable
                  key={source}
                  accessibilityLabel={t(label)}
                  accessibilityRole="button"
                  onPress={() => pickAfterSheet(source)}
                  style={({ pressed }) => [
                    chat.actionOption,
                    pressed ? chat.pressed : null,
                  ]}
                >
                  <Icon size={22} color={theme.colors.accent} />
                  <Text style={chat.actionOptionLabel}>{t(label)}</Text>
                </Pressable>
              ))}
            </View>
            <MostButton
              onPress={() => setSheetOpen(false)}
              style={chat.sheetCancel}
              variant="ghost"
            >
              {t('common.cancel')}
            </MostButton>
          </BottomSheetCard>
        </View>
        <FeedbackModalHost />
      </Modal>
    </View>
  )
}

function createStyles({ colors }: MostBoxTheme) {
  return StyleSheet.create({
    page: { flex: 1 },
    blocked: { alignItems: 'center', gap: 16, padding: 24 },
    hint: {
      color: colors.textSecondary,
      fontSize: 13,
      lineHeight: 19,
      textAlign: 'center',
    },
    empty: { padding: 24 },
    device: {
      alignItems: 'center',
      backgroundColor: colors.surfaceSubtle,
      borderRadius: 5,
      height: 40,
      justifyContent: 'center',
      width: 40,
    },
    fileOnly: { alignSelf: 'center', flex: 1, textAlign: 'left' },
  })
}
