import { useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import type { ReactNode } from 'react'
import { RefreshControl, ScrollView, StyleSheet } from 'react-native'

import { useSettleAfterKeyboard } from './use-settle-after-keyboard'

export const TabScroll = ({
  children,
  refreshing = false,
  onRefresh,
  avoidsKeyboard = false,
  headerSearchTop,
}: {
  children: ReactNode
  refreshing?: boolean
  onRefresh?: () => void
  avoidsKeyboard?: boolean
  headerSearchTop?: number | undefined
}) => {
  const theme = useTheme()
  const keyboard = useSettleAfterKeyboard({ top: headerSearchTop })
  return (
    <ScrollView
      ref={keyboard.scroll}
      onScroll={keyboard.handleScroll}
      scrollEventThrottle={16}
      scrollsToTop={false}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets={avoidsKeyboard}
      // React Native clamps its keyboard scroll to contentInset and forgets the header inset, so a
      // focused header search would pull the content under the header (RCTScrollViewComponentView).
      scrollToOverflowEnabled={headerSearchTop !== undefined}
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
