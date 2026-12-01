import { ETextRole, ETextTone, Text, useTheme } from '@dltech/atlas-ui-native'
import type { ShellRow } from '@dltech/atlas-plugin-shells/core'
import { Terminal } from 'lucide-react-native'
import { useMemo } from 'react'
import { StyleSheet, View } from 'react-native'

import { EDetailsDestination } from '../details-destination'
import { useOpenDetails } from '../use-open-details'
import { DetailsRow } from '../primitives/details-row'
import { DetailsSection } from '../primitives/details-section'
import { FoldedRows } from '../primitives/folded-rows'
import { EShellTone, type ShellRowView, shellRowViewOf } from './background-model'
import { usePublishLiveShells } from './use-live-shells'

const DOT = 8

const ShellDot = ({ tone }: { tone: EShellTone }) => {
  const theme = useTheme()
  const color = {
    [EShellTone.Running]: theme.success,
    [EShellTone.AwaitingInput]: theme.warning,
    [EShellTone.Failed]: theme.destructive,
    [EShellTone.Settled]: theme.mutedForeground,
  }[tone]
  return <View style={[styles.dot, { backgroundColor: color }]} />
}

export const BackgroundSection = ({
  sessionId,
  rows,
  tails,
}: {
  sessionId: string
  rows: readonly ShellRow[]
  tails: Readonly<Record<string, string>>
}) => {
  const openDetails = useOpenDetails()
  const views = useMemo(() => rows.map((row) => shellRowViewOf({ row, tails })), [rows, tails])
  usePublishLiveShells({ sessionId, views })
  if (rows.length === 0) return null
  const handleOpen = (view: ShellRowView) =>
    openDetails({
      kind: EDetailsDestination.Shell,
      sessionId,
      shellId: view.shellId,
      title: view.name,
    })
  return (
    <DetailsSection
      title="Background"
      trailing={
        <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
          {rows.length}
        </Text>
      }
    >
      <FoldedRows
        rows={views}
        rowKey={(view) => view.key}
        render={(view) => (
          <DetailsRow
            icon={Terminal}
            title={view.name}
            {...(view.meta === undefined ? {} : { meta: view.meta })}
            drillIn
            trailing={<ShellDot tone={view.tone} />}
            onPress={() => handleOpen(view)}
          />
        )}
      />
    </DetailsSection>
  )
}

const styles = StyleSheet.create({
  dot: {
    borderRadius: DOT / 2,
    height: DOT,
    width: DOT,
  },
})
