import { EFontFamily, EFontWeight, ETextRole, Text, useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { StyleSheet, View } from 'react-native'

const PILL_SIZE = 16

export const unreadLabelOf = (count: number): string =>
  count === 1 ? '1 unread session' : `${String(count)} unread sessions`

export const UnreadPill = ({ count }: { count: number }) => {
  const theme = useTheme()
  if (count === 0) return null
  return (
    <View
      accessible
      accessibilityLabel={unreadLabelOf(count)}
      style={[styles.pill, { backgroundColor: theme.foreground }]}
    >
      <Text
        size={ETextRole.Xs}
        family={EFontFamily.Mono}
        weight={EFontWeight.Semibold}
        color={theme.background}
      >
        {count}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  pill: {
    alignItems: 'center',
    borderRadius: PILL_SIZE / 2,
    height: PILL_SIZE,
    justifyContent: 'center',
    minWidth: PILL_SIZE,
    paddingHorizontal: space(1),
  },
})
