import { FACTORY_CHANGED_ELSEWHERE } from '@dltech/atlas-client/factory'
import { ETextRole, Text, useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { StyleSheet } from 'react-native'

export const FactoryConflictNote = () => {
  const theme = useTheme()
  return (
    <Text
      size={ETextRole.Xs}
      color={theme.warning}
      accessibilityLiveRegion="polite"
      style={styles.note}
    >
      {FACTORY_CHANGED_ELSEWHERE}
    </Text>
  )
}

const styles = StyleSheet.create({
  note: {
    paddingBottom: space(2),
    paddingHorizontal: space(4),
  },
})
