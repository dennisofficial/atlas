import { EPlanStatus } from '@dltech/atlas-core'
import { Icon, useTheme, withAlpha } from '@dltech/atlas-ui-native'
import { Check, Circle, CircleDashed } from 'lucide-react-native'
import { StyleSheet, View } from 'react-native'

const BADGE = 14
const PENDING_ALPHA = 0.5

export const TodoGlyph = ({ status }: { status: EPlanStatus }) => {
  const theme = useTheme()
  if (status === EPlanStatus.Completed) {
    return (
      <View
        accessibilityRole="image"
        accessibilityLabel="Done"
        style={[styles.badge, { backgroundColor: theme.success }]}
      >
        <Icon icon={Check} color={theme.background} size={10} />
      </View>
    )
  }
  if (status === EPlanStatus.InProgress) {
    return (
      <View accessibilityRole="image" accessibilityLabel="In progress">
        <Icon icon={Circle} color={theme.primary} size={BADGE} />
      </View>
    )
  }
  return (
    <View accessibilityRole="image" accessibilityLabel="Pending">
      <Icon
        icon={CircleDashed}
        color={withAlpha({ color: theme.mutedForeground, alpha: PENDING_ALPHA })}
        size={BADGE}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  badge: {
    alignItems: 'center',
    borderRadius: BADGE / 2,
    height: BADGE,
    justifyContent: 'center',
    width: BADGE,
  },
})
