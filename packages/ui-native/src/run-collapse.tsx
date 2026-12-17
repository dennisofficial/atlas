import { space } from '@dltech/atlas-ui/tokens'
import { ChevronUp } from 'lucide-react-native'
import { Pressable, StyleSheet, View } from 'react-native'

import { Icon } from './icon'
import { Text } from './text'
import { ETextRole } from './text-style'
import { useTheme } from './use-theme'

export const RunCollapse = ({ onCollapse }: { onCollapse: () => void }) => {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: true }}
      accessibilityLabel="Collapse run"
      hitSlop={{ top: space(2), bottom: space(2) }}
      onPress={onCollapse}
      style={styles.row}
    >
      <View style={styles.label}>
        <Text size={ETextRole.Sm} color={theme.mutedForeground}>
          Collapse run
        </Text>
        <Icon icon={ChevronUp} color={theme.mutedForeground} size={14} />
      </View>
      <View style={[styles.rule, { backgroundColor: theme.border }]} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  label: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(1),
  },
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(3),
    paddingVertical: space(2),
    width: '100%',
  },
  rule: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
  },
})
