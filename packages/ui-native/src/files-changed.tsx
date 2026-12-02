import { space } from '@dltech/atlas-ui/tokens'
import { StyleSheet, View } from 'react-native'

import { withAlpha } from './color'
import { Text } from './text'
import { ETextRole } from './text-style'
import { useTheme } from './use-theme'
import { filesChangedTextOf } from './files-changed-text'
import type { WorkedDividerFiles } from './worked-divider-label'

export const FilesChangedSummary = ({ files }: { files: WorkedDividerFiles }) => {
  const theme = useTheme()
  const muted = withAlpha({ color: theme.mutedForeground, alpha: 0.7 })
  const text = filesChangedTextOf(files)
  return (
    <View style={styles.files}>
      <Text size={ETextRole.Xs} color={muted} style={styles.number}>
        {text.files}
      </Text>
      <Text size={ETextRole.Xs} color={theme.diffAddForeground} style={styles.number}>
        {text.added}
      </Text>
      <Text size={ETextRole.Xs} color={theme.diffRemoveForeground} style={styles.number}>
        {text.removed}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  files: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 0,
    gap: space(1.5),
  },
  number: {
    fontVariant: ['tabular-nums'],
  },
})
