import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import {
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react-native'
import { useI18n } from '../i18n'
import {
  darkTheme,
  lightTheme,
  type MostBoxTheme,
  useMostBoxTheme,
} from './theme'
import { BottomSheetCard, IconButton } from './components'
import { FeedbackLayer } from './FeedbackLayer'
import { runFeedbackAction } from './feedbackModel'

export type FeedbackButton = {
  text: string
  style?: 'default' | 'cancel' | 'destructive'
  onPress?: () => void
}

export type ToastTone = 'info' | 'success' | 'error'
export type ToastAction = {
  label: string
  onPress: () => void
}

type AlertOptions = {
  cancelable?: boolean
}

type DialogState = {
  title: string
  message?: string
  buttons: FeedbackButton[]
  cancelable: boolean
}

type ToastState = {
  actions: ToastAction[]
  id: number
  message: string
  tone: ToastTone
}

type FeedbackContextValue = {
  alert: (
    title: string,
    message?: string,
    buttons?: FeedbackButton[],
    options?: AlertOptions
  ) => void
  toast: (message: string, tone?: ToastTone, actions?: ToastAction[]) => void
}

const FeedbackContext = createContext<FeedbackContextValue | null>(null)

type FeedbackPortalValue = {
  dialogLayer: ReactNode
  toastLayer: ReactNode
}

const FeedbackPortalContext = createContext<FeedbackPortalValue | null>(null)

// iOS 的原生 Modal 会占据独立的 UIViewController，根视图里的反馈层既会被
// Modal 盖住，嵌套再弹一个 Modal 也会呈现失败并卡死触摸。这里让每个 Modal
// 挂一个宿主，由最上层宿主在当前 Modal 内部渲染确认框和 toast。
// 安卓的 toast 同样会被 Modal 盖住，也由宿主渲染；确认框自带 Modal，不受影响。
let hostSequence = 0
let hostStack: number[] = []
const hostListeners = new Set<() => void>()

function emitHostChange() {
  for (const listener of hostListeners) listener()
}

function subscribeHosts(listener: () => void) {
  hostListeners.add(listener)
  return () => {
    hostListeners.delete(listener)
  }
}

function getTopHostId() {
  return hostStack.length ? hostStack[hostStack.length - 1] : 0
}

function addHost(id: number) {
  if (hostStack.includes(id)) return
  hostStack = [...hostStack, id]
  emitHostChange()
}

function removeHost(id: number) {
  if (!hostStack.includes(id)) return
  hostStack = hostStack.filter(item => item !== id)
  emitHostChange()
}

export function FeedbackModalHost() {
  const [id] = useState(() => {
    hostSequence += 1
    return hostSequence
  })
  const topHostId = useSyncExternalStore(
    subscribeHosts,
    getTopHostId,
    getTopHostId
  )
  const portal = useContext(FeedbackPortalContext)

  useEffect(() => {
    if (Platform.OS === 'web') return
    addHost(id)
    return () => removeHost(id)
  }, [id])

  if (Platform.OS === 'web' || !portal || topHostId !== id) return null

  return (
    <View pointerEvents="box-none" style={layerStyles.hostRoot}>
      {portal.toastLayer ? (
        <View pointerEvents="box-none" style={layerStyles.toastRoot}>
          {portal.toastLayer}
        </View>
      ) : null}
      {Platform.OS === 'ios' ? portal.dialogLayer : null}
    </View>
  )
}

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  const theme = useMostBoxTheme()
  const styles = feedbackStyles[theme.mode]
  const [dialog, setDialog] = useState<DialogState | null>(null)
  const [toastState, setToastState] = useState<ToastState | null>(null)
  const [keyboardHeight, setKeyboardHeight] = useState(0)
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(
    () => () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    },
    []
  )

  useEffect(() => {
    if (Platform.OS !== 'ios') return
    const frame = Keyboard.addListener('keyboardWillChangeFrame', event => {
      setKeyboardHeight(Math.max(0, event.endCoordinates.height))
    })
    const hide = Keyboard.addListener('keyboardWillHide', () => {
      setKeyboardHeight(0)
    })
    return () => {
      frame.remove()
      hide.remove()
    }
  }, [])

  const alert = useCallback(
    (
      title: string,
      message?: string,
      buttons?: FeedbackButton[],
      options?: AlertOptions
    ) => {
      setDialog({
        title,
        message,
        buttons:
          buttons?.length === 0 ? [] : buttons || [{ text: t('common.ok') }],
        cancelable: options?.cancelable !== false,
      })
    },
    [t]
  )

  const toast = useCallback(
    (
      message: string,
      tone: ToastTone = 'info',
      actions: ToastAction[] = []
    ) => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
      const next = {
        actions: actions.slice(0, 2),
        id: Date.now(),
        message,
        tone,
      }
      setToastState(next)
      toastTimerRef.current = setTimeout(
        () => {
          setToastState(current => (current?.id === next.id ? null : current))
          toastTimerRef.current = null
        },
        actions.length ? 5200 : 2600
      )
    },
    []
  )

  const dismissDialog = () => {
    if (dialog?.cancelable) setDialog(null)
  }

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current)
      toastTimerRef.current = null
    }
    setToastState(null)
  }, [])

  const runButton = (button: FeedbackButton) => {
    runFeedbackAction(() => setDialog(null), button.onPress)
  }

  const ToastIcon =
    toastState?.tone === 'success'
      ? CircleCheck
      : toastState?.tone === 'error'
        ? CircleAlert
        : Info
  const toastColor =
    toastState?.tone === 'success'
      ? theme.colors.success
      : toastState?.tone === 'error'
        ? theme.colors.danger
        : theme.colors.info

  const topHostId = useSyncExternalStore(
    subscribeHosts,
    getTopHostId,
    getTopHostId
  )
  const iosInlineFeedback = Platform.OS === 'ios'
  const portalHostActive = topHostId !== 0

  const dialogLayer = dialog ? (
    <View style={styles.overlay}>
      <Pressable
        accessibilityLabel={t('common.close')}
        accessibilityRole="button"
        onPress={dismissDialog}
        style={StyleSheet.absoluteFill}
      />
      <BottomSheetCard style={styles.dialogCard}>
        <View style={styles.dialogHeader}>
          <View style={styles.dialogTitleGroup}>
            <CircleAlert size={20} color={theme.colors.accent} />
            <Text maxFontSizeMultiplier={1.8} style={styles.dialogTitle}>
              {dialog.title}
            </Text>
          </View>
          {dialog.cancelable ? (
            <IconButton
              accessibilityLabel={t('common.close')}
              onPress={dismissDialog}
              variant="ghost"
            >
              <X size={20} color={theme.colors.textSecondary} />
            </IconButton>
          ) : null}
        </View>
        {dialog.message ? (
          <Text selectable maxFontSizeMultiplier={2} style={styles.message}>
            {dialog.message}
          </Text>
        ) : null}
        <View style={styles.actions}>
          {dialog.buttons.map((button, index) => (
            <Pressable
              accessibilityRole="button"
              key={`${button.text}-${index}`}
              onPress={() => runButton(button)}
              style={({ pressed }) => [
                styles.action,
                button.style === 'destructive'
                  ? styles.actionDestructive
                  : null,
                button.style === 'cancel' ? styles.actionCancel : null,
                pressed ? styles.pressed : null,
              ]}
            >
              <Text
                maxFontSizeMultiplier={1.8}
                style={[
                  styles.actionText,
                  button.style === 'destructive'
                    ? styles.actionTextDestructive
                    : null,
                ]}
              >
                {button.text}
              </Text>
            </Pressable>
          ))}
        </View>
      </BottomSheetCard>
    </View>
  ) : null

  const toastLayer = toastState ? (
    <View style={styles.toastLayer}>
      <View
        accessibilityLiveRegion="polite"
        style={[
          styles.toastWrap,
          keyboardHeight > 0 ? { bottom: keyboardHeight + 12 } : null,
        ]}
      >
        <View style={styles.toast}>
          <ToastIcon size={18} color={toastColor} />
          <Text maxFontSizeMultiplier={1.8} style={styles.toastText}>
            {toastState.message}
          </Text>
          {toastState.actions.map(action => (
            <Pressable
              accessibilityRole="button"
              key={action.label}
              onPress={() => {
                dismissToast()
                action.onPress()
              }}
              style={({ pressed }) => [
                styles.toastAction,
                pressed ? styles.pressed : null,
              ]}
            >
              <Text style={styles.toastActionText}>{action.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  ) : null

  return (
    <FeedbackContext.Provider value={{ alert, toast }}>
      <FeedbackPortalContext.Provider value={{ dialogLayer, toastLayer }}>
        {children}

        {iosInlineFeedback ? (
          portalHostActive ? null : (
            <>
              {dialogLayer ? (
                <View pointerEvents="box-none" style={layerStyles.dialogRoot}>
                  {dialogLayer}
                </View>
              ) : null}
              {toastLayer ? (
                <View pointerEvents="box-none" style={layerStyles.toastRoot}>
                  {toastLayer}
                </View>
              ) : null}
            </>
          )
        ) : (
          <>
            <FeedbackLayer
              onRequestClose={dismissDialog}
              visible={Boolean(dialog)}
            >
              {dialogLayer}
            </FeedbackLayer>

            <FeedbackLayer
              modal={false}
              onRequestClose={dismissToast}
              visible={Boolean(toastState) && !portalHostActive}
            >
              {toastLayer}
            </FeedbackLayer>
          </>
        )}
      </FeedbackPortalContext.Provider>
    </FeedbackContext.Provider>
  )
}

export function useFeedback() {
  const value = useContext(FeedbackContext)
  if (!value)
    throw new Error('useFeedback must be used inside FeedbackProvider')
  return value
}

function createStyles(theme: MostBoxTheme) {
  return StyleSheet.create({
    overlay: {
      alignItems: 'center',
      backgroundColor: theme.colors.overlay,
      bottom: 0,
      justifyContent: 'center',
      left: 0,
      padding: 20,
      position: 'absolute',
      right: 0,
      top: 0,
    },
    dialogCard: {
      borderRadius: theme.radii.small,
      gap: 16,
      maxWidth: 480,
      padding: 20,
      width: '100%',
    },
    dialogHeader: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    dialogTitleGroup: {
      alignItems: 'center',
      flex: 1,
      flexDirection: 'row',
      gap: 10,
    },
    dialogTitle: {
      color: theme.colors.text,
      flex: 1,
      fontSize: 19,
      fontWeight: '700',
    },
    message: {
      color: theme.colors.textSecondary,
      fontSize: 15,
      lineHeight: 23,
    },
    actions: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 10,
      justifyContent: 'flex-end',
    },
    action: {
      alignItems: 'center',
      backgroundColor: theme.colors.accentSoft,
      borderColor: theme.colors.borderStrong,
      borderRadius: theme.radii.small,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: 44,
      minWidth: 96,
      paddingHorizontal: 16,
    },
    actionCancel: {
      backgroundColor: theme.colors.surfaceSubtle,
    },
    actionDestructive: {
      backgroundColor: theme.colors.dangerSoft,
      borderColor: theme.colors.danger,
    },
    actionText: {
      color: theme.colors.accent,
      fontSize: 15,
      fontWeight: '700',
    },
    actionTextDestructive: {
      color: theme.colors.danger,
    },
    pressed: {
      opacity: 0.7,
    },
    toastLayer: {
      flex: 1,
      pointerEvents: 'box-none',
    },
    toastWrap: {
      alignItems: 'center',
      bottom: 92,
      left: 16,
      pointerEvents: 'box-none',
      position: 'absolute',
      right: 16,
      zIndex: 30,
    },
    toast: {
      alignItems: 'center',
      backgroundColor: theme.colors.surfaceElevated,
      borderColor: theme.colors.borderStrong,
      borderRadius: theme.radii.small,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 10,
      maxWidth: 520,
      minHeight: 48,
      paddingHorizontal: 16,
      paddingVertical: 10,
      shadowColor: theme.shadow.color,
      shadowOffset: { height: theme.shadow.offsetY, width: 0 },
      shadowOpacity: theme.shadow.opacity,
      shadowRadius: theme.shadow.radius,
      width: '100%',
    },
    toastText: {
      color: theme.colors.text,
      flex: 1,
      fontSize: 14,
      lineHeight: 20,
    },
    toastAction: {
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 40,
      paddingHorizontal: 8,
    },
    toastActionText: {
      color: theme.colors.accent,
      fontSize: 13,
      fontWeight: '700',
    },
  })
}

const feedbackStyles = {
  light: createStyles(lightTheme),
  dark: createStyles(darkTheme),
}

const layerStyles = StyleSheet.create({
  dialogRoot: {
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    zIndex: 1001,
  },
  hostRoot: {
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    zIndex: 1001,
  },
  toastRoot: {
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    zIndex: 1002,
  },
})
