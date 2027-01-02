import { kpiFenceOf } from '@dltech/atlas-core'
import { KpiFenceProvider, useIsDark, useTheme } from '@dltech/atlas-ui-native'
import { useFonts } from 'expo-font'
import { ObserveRoot, useObserve } from 'expo-observe'
import { Stack, ThemeProvider } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useEffect } from 'react'
import { StyleSheet } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { KeyboardProvider } from 'react-native-keyboard-controller'

import { AnalyticsIdentity } from '../analytics/analytics-identity'
import { AnalyticsProvider, analyticsEnabled } from '../analytics/analytics-provider'
import { PushRegistrationCapture } from '../analytics/push-registration-capture'
import { AuthProvider, useAuth } from '../auth/auth-provider'
import { EAuthState } from '../auth/auth-reducer'
import { CrashScreen } from '../errors/crash-screen'
import { installBackgroundNotifications } from '../push/background-notifications'
import { installNotificationHandler } from '../push/notification-handler'
import { installNotificationCategory } from '../push/notification-track'
import { useIncomingSessions } from '../push/use-incoming-sessions'
import { SettingsProvider } from '../settings/settings-provider'
import { ThemeModeSync } from '../settings/theme-mode-sync'
import { SplashOverlay } from '../splash/splash-overlay'
import { fontAssets } from '../theme/fonts'
import { navigationThemeOf } from '../theme/navigation-theme'
import { installWebReset } from '../theme/web-reset'
import { UpdateCard } from '../updates/update-card'

export const ErrorBoundary = CrashScreen

installNotificationHandler()
void installNotificationCategory()
installBackgroundNotifications()
installWebReset()
void SplashScreen.preventAutoHideAsync()

const RootStack = ({ fontsReady }: { fontsReady: boolean }) => {
  const { state, api } = useAuth()
  const signedIn = state === EAuthState.SignedIn
  const settled = state !== EAuthState.Loading
  const { markInteractive } = useObserve()
  useIncomingSessions({ state, api })

  useEffect(() => {
    if (fontsReady && settled) markInteractive()
  }, [fontsReady, settled, markInteractive])

  return (
    <>
      {settled ? (
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Protected guard={signedIn}>
            <Stack.Screen name="(app)" />
          </Stack.Protected>
          <Stack.Protected guard={!signedIn}>
            <Stack.Screen name="sign-in" />
          </Stack.Protected>
          <Stack.Screen name="auth/callback" options={{ presentation: 'modal' }} />
        </Stack>
      ) : null}
      <UpdateCard />
      <SplashOverlay ready={fontsReady && settled} />
    </>
  )
}

const RootLayout = () => {
  const theme = useTheme()
  const dark = useIsDark()
  const [fontsLoaded, fontError] = useFonts(fontAssets)
  return (
    <GestureHandlerRootView style={styles.root}>
      <KeyboardProvider>
        <AnalyticsProvider>
          <ThemeProvider value={navigationThemeOf({ theme, dark })}>
            <AuthProvider>
              {analyticsEnabled ? <AnalyticsIdentity /> : null}
              {analyticsEnabled ? <PushRegistrationCapture /> : null}
              <SettingsProvider>
                <ThemeModeSync />
                <KpiFenceProvider value={kpiFenceOf}>
                  <RootStack fontsReady={fontsLoaded || fontError !== null} />
                </KpiFenceProvider>
                <StatusBar style={dark ? 'light' : 'dark'} />
              </SettingsProvider>
            </AuthProvider>
          </ThemeProvider>
        </AnalyticsProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  )
}

export default ObserveRoot.wrap(RootLayout)

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
})
