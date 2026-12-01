import { ETextRole, ETextTone, Text, useTheme } from '@dltech/atlas-ui-native'
import { radius, space } from '@dltech/atlas-ui/tokens'
import { Pressable, StyleSheet } from 'react-native'

export const RetryAction = ({
  label,
  disabled,
  compact,
  onPress,
}: {
  label: string
  disabled: boolean
  compact: boolean
  onPress: () => void
}) => {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [
        styles.retry,
        compact ? styles.compact : null,
        {
          backgroundColor: pressed ? theme.muted : theme.background,
          borderColor: theme.destructive,
        },
      ]}
    >
      <Text size={ETextRole.Xs} tone={disabled ? ETextTone.Muted : ETextTone.Destructive}>
        Retry
      </Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  retry: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderCurve: 'continuous',
    borderRadius: radius(0.8),
    borderWidth: 1,
    height: 24,
    justifyContent: 'center',
    paddingHorizontal: space(2),
  },
  compact: {
    height: 20,
    paddingHorizontal: space(1),
  },
})
