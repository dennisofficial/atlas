import { Button, EButtonSize, EButtonVariant, useIsDark, useTheme } from '@dltech/atlas-ui-native'
import { Image } from 'expo-image'
import { router, Stack, useFocusEffect } from 'expo-router'
import { PanelLeft } from 'lucide-react-native'
import { useCallback, useEffect } from 'react'
import { Platform, StyleSheet, View } from 'react-native'

import { usePosture } from '../../../../layout/use-posture'
import { newSessionHeaderItemOf } from '../../../../navigation/header-options'
import { NewSessionButton } from '../../../../navigation/new-session-button'
import { sessionsTabHrefOf } from '../../../../navigation/root-navigation'
import { SessionsButton } from '../../../../navigation/sessions-button'
import { opensDrawerWithoutSessionOf, panelBesidePaneOf } from '../../../../sessions/drawer-layout'
import { useSelectedSession, useSelectedSessionLoaded } from '../../../../sessions/selected-session'
import { useSessionsDrawer } from '../../../../sessions/sessions-drawer-state'
import { SPLASH_MARK_ASPECT, splashMarkOf } from '../../../../splash/splash-mark'

const MARK_WIDTH = 96

export default function SessionsIndexScreen() {
  const theme = useTheme()
  const isDark = useIsDark()
  const selected = useSelectedSession()
  const loaded = useSelectedSessionLoaded()
  const posture = usePosture()
  const { open: drawerOpen, setOpen } = useSessionsDrawer()
  const panelBeside = panelBesidePaneOf({ listLayout: posture.sessionsList, drawerOpen })
  const handleSessionsPress = useCallback(
    () => setOpen(!panelBesidePaneOf({ listLayout: posture.sessionsList, drawerOpen })),
    [drawerOpen, posture.sessionsList, setOpen],
  )

  useEffect(() => {
    if (!loaded || selected === null) return
    router.replace(sessionsTabHrefOf({ selected }))
  }, [loaded, selected])

  useFocusEffect(
    useCallback(() => {
      if (!loaded) return
      if (!opensDrawerWithoutSessionOf({ listLayout: posture.sessionsList, selected })) return
      setOpen(true)
    }, [loaded, selected, posture.sessionsList, setOpen]),
  )

  return (
    <View style={[styles.screen, { backgroundColor: theme.sidebar }]}>
      <Stack.Screen
        options={{
          unstable_headerLeftItems: () =>
            Platform.OS === 'ios'
              ? [
                  {
                    type: 'custom',
                    element: <SessionsButton onPress={handleSessionsPress} />,
                    hidesSharedBackground: false,
                  },
                ]
              : [],
          unstable_headerRightItems: () =>
            Platform.OS === 'ios' && !panelBeside ? [newSessionHeaderItemOf()] : [],
          headerLeft:
            Platform.OS !== 'ios'
              ? () => (
                  <Button
                    label="Sessions"
                    icon={PanelLeft}
                    variant={EButtonVariant.Ghost}
                    size={EButtonSize.IconLg}
                    onPress={handleSessionsPress}
                  />
                )
              : undefined,
          headerRight:
            Platform.OS === 'ios' || panelBeside ? undefined : () => <NewSessionButton />,
        }}
      />
      <Image
        source={splashMarkOf({ dark: isDark })}
        style={styles.mark}
        contentFit="contain"
        accessibilityLabel="Atlas"
      />
    </View>
  )
}

const styles = StyleSheet.create({
  mark: {
    height: MARK_WIDTH / SPLASH_MARK_ASPECT,
    width: MARK_WIDTH,
  },
  screen: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
})
