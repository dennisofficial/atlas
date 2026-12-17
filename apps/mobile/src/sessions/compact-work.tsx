import { pullRequestDisplayOf } from '@dltech/atlas-plugin-github/core'
import { Icon, useTheme } from '@dltech/atlas-ui-native'
import { FastForward, GitBranch } from 'lucide-react-native'
import { StyleSheet, View } from 'react-native'

import { GLYPH_ICON, toneColorOf } from './pull-request-chip'
import { EWorkKind, type SessionWork } from './session-groups'

const WORK_ICON_SIZE = 16
const MARKER_ICON_SIZE = 12

export const CompactWork = ({ work }: { work: SessionWork }) => {
  const theme = useTheme()
  if (work.kind === EWorkKind.Branch) {
    return (
      <View accessibilityLabel={work.branch ?? 'No branch yet'}>
        <Icon icon={GitBranch} color={theme.mutedForeground} size={WORK_ICON_SIZE} />
      </View>
    )
  }
  const display = pullRequestDisplayOf(work.pullRequest)
  return (
    <View
      accessibilityLabel={`Pull request #${work.pullRequest.number}, ${display.stateWord}`}
      style={styles.row}
    >
      <Icon
        icon={GLYPH_ICON[display.glyph]}
        color={toneColorOf({ tone: display.tone, theme })}
        size={WORK_ICON_SIZE}
      />
      {display.autoMerge ? (
        <Icon icon={FastForward} color={theme.mutedForeground} size={MARKER_ICON_SIZE} />
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 4,
  },
})
