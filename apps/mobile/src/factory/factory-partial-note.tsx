import { ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { StyleSheet } from 'react-native'

export const FactoryPartialNote = ({ words }: { words: string | null }) =>
  words === null ? null : (
    <Text size={ETextRole.Xs} tone={ETextTone.Muted} style={styles.note}>
      {words}
    </Text>
  )

const styles = StyleSheet.create({
  note: {
    paddingHorizontal: space(1),
  },
})
