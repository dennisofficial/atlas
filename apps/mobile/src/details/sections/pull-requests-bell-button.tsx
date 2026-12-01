import { Icon, useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { Bell, BellOff } from 'lucide-react-native'
import { Pressable, StyleSheet } from 'react-native'

export const PullRequestBellButton = ({
  label,
  watching,
  busy,
  onPress,
}: {
  label: string
  watching: boolean
  busy: boolean
  onPress: () => void
}) => {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: watching, disabled: busy, busy }}
      disabled={busy}
      hitSlop={space(2.5)}
      onPress={onPress}
      style={[styles.bell, busy ? styles.busy : null]}
    >
      <Icon
        icon={watching ? Bell : BellOff}
        color={watching ? theme.foreground : theme.mutedForeground}
        size={14}
      />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  bell: {
    alignItems: 'center',
    height: 20,
    justifyContent: 'center',
    width: 20,
  },
  busy: {
    opacity: 0.5,
  },
})
