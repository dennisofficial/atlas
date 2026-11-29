import { useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import type { ReactNode } from 'react'
import { ScrollView, StyleSheet } from 'react-native'

import { SettingsPageHeader } from './settings-page-header'

export const SettingsScroll = ({ children, top }: { children: ReactNode; top?: ReactNode }) => {
  const theme = useTheme()
  return (
    <ScrollView
      scrollsToTop={false}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.scroll}
    >
      {top}
      <SettingsPageHeader />
      {children}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  scroll: {
    alignSelf: 'center',
    gap: space(6),
    maxWidth: 720,
    padding: space(4),
    paddingBottom: space(10),
    width: '100%',
  },
})
