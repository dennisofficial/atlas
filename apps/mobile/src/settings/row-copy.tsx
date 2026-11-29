import { ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { StyleSheet, View } from 'react-native'

export const RowCopy = ({ label, detail }: { label: string; detail?: string | undefined }) => (
  <View style={styles.copy}>
    <Text size={ETextRole.Base}>{label}</Text>
    {detail === undefined ? null : (
      <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
        {detail}
      </Text>
    )}
  </View>
)

const styles = StyleSheet.create({
  copy: {
    flexShrink: 1,
    gap: space(1),
  },
})
