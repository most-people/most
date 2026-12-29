import type { ReactNode } from 'react'
import {
  Dimensions,
  Platform,
  type StyleProp,
  type ViewStyle,
} from 'react-native'
import {
  initialWindowMetrics,
  SafeAreaProvider,
  SafeAreaView,
} from 'react-native-safe-area-context'

// Without initial metrics the provider renders nothing until the native side
// reports the insets. On iOS that single event can get lost at launch, which
// left the whole app blank while it kept running.
const initialMetrics =
  Platform.OS === 'web'
    ? null
    : (initialWindowMetrics ?? {
        insets: { top: 0, right: 0, bottom: 0, left: 0 },
        frame: {
          x: 0,
          y: 0,
          width: Dimensions.get('window').width,
          height: Dimensions.get('window').height,
        },
      })

type AppSafeAreaProviderProps = {
  children: ReactNode
}

export function AppSafeAreaProvider({ children }: AppSafeAreaProviderProps) {
  return (
    <SafeAreaProvider initialMetrics={initialMetrics}>
      {children}
    </SafeAreaProvider>
  )
}

type ModalSafeAreaViewProps = {
  children: ReactNode
  style?: StyleProp<ViewStyle>
}

/**
 * The safe area inside a Modal. A Modal is a window of its own on iOS: without
 * a provider in it, the insets stay zero and the page lies under the status bar.
 */
export function ModalSafeAreaView({ children, style }: ModalSafeAreaViewProps) {
  return (
    <AppSafeAreaProvider>
      <SafeAreaView style={style}>{children}</SafeAreaView>
    </AppSafeAreaProvider>
  )
}
