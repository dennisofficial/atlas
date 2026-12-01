import { ETextRole, ETextTone, Icon, Text, useTheme, withAlpha } from '@dltech/atlas-ui-native'
import { radius, space } from '@dltech/atlas-ui/tokens'
import type { LucideIcon } from 'lucide-react-native'
import { Pressable, StyleSheet } from 'react-native'

const ICON_SIZE = 14
const BOX = 28
const PRESSED_ALPHA = 0.1
const DISABLED_OPACITY = 0.4

export const DetailsAction = ({
  label,
  icon,
  tone = ETextTone.Muted,
  disabled = false,
  onPress,
}: {
  label: string
  icon?: LucideIcon
  tone?: ETextTone
  disabled?: boolean
  onPress: () => void
}) => {
  const theme = useTheme()
  const color = tone === ETextTone.Destructive ? theme.destructive : theme.mutedForeground
  const pressedFill = withAlpha({ color: theme.foreground, alpha: PRESSED_ALPHA })
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={space(1.5)}
      onPress={onPress}
      style={({ pressed }) => [
        icon === undefined ? styles.text : styles.icon,
        disabled ? { opacity: DISABLED_OPACITY } : null,
        pressed ? { backgroundColor: pressedFill } : null,
      ]}
    >
      {icon === undefined ? (
        <Text size={ETextRole.Xs} tone={tone}>
          {label}
        </Text>
      ) : (
        <Icon icon={icon} color={color} size={ICON_SIZE} />
      )}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  icon: {
    alignItems: 'center',
    borderRadius: radius(0.8),
    height: BOX,
    justifyContent: 'center',
    width: BOX,
  },
  text: {
    borderRadius: radius(0.8),
    justifyContent: 'center',
    minHeight: BOX,
    paddingHorizontal: space(1.5),
  },
})
