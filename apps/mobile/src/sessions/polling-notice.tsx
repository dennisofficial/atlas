import { EFontWeight, ETextRole, ETextTone, Icon, Text, useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import * as WebBrowser from 'expo-web-browser'
import { ArrowUpRight, ClockArrowDown, X } from 'lucide-react-native'
import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { useAuth } from '../auth/auth-provider'
import { dismissAppInstallNotice } from './repo-tracking-source'

const NOTICE_ICON_SIZE = 14
const CLOSE_ICON_SIZE = 14
const CLOSE_HIT_SLOP = space(2)

export const PollingNotice = ({
  repoFullName,
  installUrl,
}: {
  repoFullName: string
  installUrl: string
}) => {
  const theme = useTheme()
  const { api } = useAuth()
  const [hidden, setHidden] = useState(false)
  const dismissLabel = `Dismiss the polling notice for ${repoFullName}`

  const handleDismiss = () => {
    if (api === undefined) return
    setHidden(true)
    void dismissAppInstallNotice({ api, repoFullName }).catch(() => setHidden(false))
  }

  const handleInstall = () => {
    void WebBrowser.openBrowserAsync(installUrl)
  }

  if (hidden) return null

  return (
    <View accessibilityLabel={`Polling for ${repoFullName}`} style={styles.notice}>
      <Icon icon={ClockArrowDown} color={theme.warning} size={NOTICE_ICON_SIZE} />
      <View style={styles.body}>
        <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
          Polling: up to 5 min for PR updates
        </Text>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel="Install Atlas GitHub App"
          hitSlop={space(1)}
          onPress={handleInstall}
          style={({ pressed }) => [styles.install, pressed ? { opacity: 0.6 } : null]}
        >
          <Text size={ETextRole.Xs} weight={EFontWeight.Medium}>
            Install Atlas GitHub App
          </Text>
          <Icon icon={ArrowUpRight} color={theme.foreground} size={12} />
        </Pressable>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={dismissLabel}
        hitSlop={CLOSE_HIT_SLOP}
        onPress={handleDismiss}
        style={({ pressed }) => [
          styles.close,
          pressed ? { backgroundColor: theme.sidebarAccent } : null,
        ]}
      >
        <Icon icon={X} color={theme.mutedForeground} size={CLOSE_ICON_SIZE} />
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  notice: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: space(1.5),
    paddingBottom: space(1),
    paddingHorizontal: space(2),
  },
  body: {
    flex: 1,
    gap: space(1),
    minWidth: 0,
  },
  install: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    flexDirection: 'row',
    gap: space(0.5),
    minHeight: 24,
  },
  close: {
    alignItems: 'center',
    borderRadius: 6,
    height: 24,
    justifyContent: 'center',
    width: 24,
  },
})
