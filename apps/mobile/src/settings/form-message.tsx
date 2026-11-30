import { ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { StyleSheet } from 'react-native'

export const FormMessage = ({ text, error = false }: { text: string; error?: boolean }) => (
  <Text
    size={ETextRole.Sm}
    tone={error ? ETextTone.Destructive : ETextTone.Muted}
    style={styles.message}
  >
    {text}
  </Text>
)

const styles = StyleSheet.create({
  message: {
    paddingHorizontal: space(1),
  },
})
