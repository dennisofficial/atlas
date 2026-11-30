import { CardRow, ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { StyleSheet } from 'react-native'

export const NoteRow = ({ text, tone = ETextTone.Muted }: { text: string; tone?: ETextTone }) => (
  <CardRow>
    <Text size={ETextRole.Sm} tone={tone} style={styles.text}>
      {text}
    </Text>
  </CardRow>
)

const styles = StyleSheet.create({
  text: {
    flexShrink: 1,
  },
})
