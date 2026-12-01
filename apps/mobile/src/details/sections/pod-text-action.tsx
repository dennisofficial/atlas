import { ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { Pressable } from 'react-native'

export const PodTextAction = ({
  label,
  onPress,
  disabled = false,
}: {
  label: string
  onPress: () => void
  disabled?: boolean
}) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ disabled }}
    disabled={disabled}
    hitSlop={8}
    onPress={onPress}
    style={{ opacity: disabled ? 0.5 : 1 }}
  >
    <Text size={ETextRole.Xs} tone={ETextTone.Link}>
      {label}
    </Text>
  </Pressable>
)
