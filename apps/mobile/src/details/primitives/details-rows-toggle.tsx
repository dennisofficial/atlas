import { EFontWeight, ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { Pressable, StyleSheet } from 'react-native'

export const DetailsRowsToggle = ({
  label,
  expanded,
  onPress,
}: {
  label: string
  expanded: boolean
  onPress: () => void
}) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ expanded }}
    hitSlop={space(2)}
    onPress={onPress}
    style={styles.toggle}
  >
    <Text size={ETextRole.Xs} tone={ETextTone.Muted} weight={EFontWeight.Medium}>
      {label}
    </Text>
  </Pressable>
)

const styles = StyleSheet.create({
  toggle: {
    alignSelf: 'flex-start',
    paddingVertical: space(1),
  },
})
