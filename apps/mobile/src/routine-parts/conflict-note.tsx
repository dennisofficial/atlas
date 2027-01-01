import { CHANGED_ELSEWHERE } from '@dltech/atlas-client/routines'
import { ETextRole, Text, useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { StyleSheet } from 'react-native'

export const ConflictNote = () => {
  const theme = useTheme()
  return (
    <Text
      size={ETextRole.Xs}
      color={theme.warning}
      accessibilityLiveRegion="polite"
      style={styles.note}
    >
      {CHANGED_ELSEWHERE}
    </Text>
  )
}

const styles = StyleSheet.create({
  note: {
    paddingBottom: space(2),
    paddingHorizontal: space(4),
  },
})
