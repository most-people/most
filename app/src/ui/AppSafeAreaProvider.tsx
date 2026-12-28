import type { ReactNode } from 'react'
import { Dimensions, Platform } from 'react-native'
import {
  initialWindowMetrics,
  SafeAreaProvider,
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
