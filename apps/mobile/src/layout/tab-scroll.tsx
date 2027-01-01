import { useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import type { ReactNode } from 'react'
import { RefreshControl, ScrollView, StyleSheet } from 'react-native'

export const TabScroll = ({
  children,
  refreshing = false,
  onRefresh,
  avoidsKeyboard = false,
}: {
  children: ReactNode
  refreshing?: boolean
  onRefresh?: () => void
  avoidsKeyboard?: boolean
}) => {
  const theme = useTheme()
  return (
    <ScrollView
      scrollsToTop={false}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets={avoidsKeyboard}
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.scroll}
      refreshControl={
        onRefresh === undefined ? undefined : (
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.primary} />
        )
      }
    >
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
