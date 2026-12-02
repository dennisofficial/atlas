import { space } from '@dltech/atlas-ui/tokens'
import { ChevronRight } from 'lucide-react-native'
import { Pressable, StyleSheet, View } from 'react-native'

import { FilesChangedSummary } from './files-changed'
import { Icon } from './icon'
import { Text } from './text'
import { ETextRole } from './text-style'
import { useTheme } from './use-theme'
import {
  workedDividerLabelOf,
  workedLabelOf,
  type WorkedDividerFiles,
} from './worked-divider-label'

export const WorkedDivider = ({
  duration,
  files,
  open,
  onToggle,
}: {
  duration: string
  files: WorkedDividerFiles | null
  open: boolean
  onToggle: () => void
}) => {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={workedDividerLabelOf({ duration, files })}
      hitSlop={{ top: space(2), bottom: space(2) }}
      onPress={onToggle}
      style={[styles.divider, { borderBottomColor: theme.border }]}
    >
      <View style={styles.title}>
        <Text size={ETextRole.Sm} color={theme.mutedForeground} numberOfLines={1}>
          {workedLabelOf(duration)}
        </Text>
        <View style={{ transform: [{ rotate: open ? '90deg' : '0deg' }] }}>
          <Icon icon={ChevronRight} color={theme.mutedForeground} size={16} />
        </View>
      </View>
      {files === null ? null : <FilesChangedSummary files={files} />}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  divider: {
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: space(3),
    justifyContent: 'space-between',
    paddingBottom: space(2),
    width: '100%',
  },
  title: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 1,
    gap: space(1),
  },
})
