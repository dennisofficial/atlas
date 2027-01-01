import { Icon, useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { X } from 'lucide-react-native'
import { Pressable, StyleSheet } from 'react-native'

import type { TRoutineKpiMenuProps } from './routine-kpi-menu-props'

export const RoutineKpiMenu = ({ label, onRemove }: TRoutineKpiMenuProps) => {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Remove ${label}`}
      hitSlop={space(2)}
      onPress={onRemove}
      style={styles.button}
    >
      <Icon icon={X} color={theme.mutedForeground} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    height: 32,
    justifyContent: 'center',
    width: space(6),
  },
})
