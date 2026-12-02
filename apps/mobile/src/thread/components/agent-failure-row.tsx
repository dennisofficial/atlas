import { EFontWeight, ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { StyleSheet, View } from 'react-native'

export const AGENT_FAILURE_TITLE = 'This sub-agent failed'

export const AgentFailureRow = ({ failure }: { failure: string }) => (
  <View accessibilityRole="alert" style={styles.row}>
    <Text size={ETextRole.Sm} tone={ETextTone.Destructive} weight={EFontWeight.Medium}>
      {AGENT_FAILURE_TITLE}
    </Text>
    <Text size={ETextRole.Xs} tone={ETextTone.Destructive} selectable>
      {failure}
    </Text>
  </View>
)

const styles = StyleSheet.create({
  row: {
    gap: space(1),
    paddingVertical: space(1.5),
  },
})
