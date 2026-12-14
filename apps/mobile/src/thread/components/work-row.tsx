import { EEntryKind } from '@dltech/atlas-client/transcript'
import { space } from '@dltech/atlas-ui/tokens'
import { Reasoning, Step, Trace, useTheme, Spinner } from '@dltech/atlas-ui-native'
import { StyleSheet, View } from 'react-native'

import { useClockNow } from '../clock'
import type { WorkItem, WorkRow } from '../rows'
import { elapsedOf } from '../work-rows'
import { ToolRowView } from './tool-row'

const labelOf = (args: { row: WorkRow; elapsed: string }): string => {
  const { row, elapsed } = args
  if (elapsed.length === 0) return row.running ? 'Working' : 'Worked'
  return row.running ? `Working for ${elapsed}` : `Worked for ${elapsed}`
}

const stepsLabelOf = (count: number): string => `${count} ${count === 1 ? 'step' : 'steps'}`

const ItemView = ({
  item,
  onOpenAgent,
}: {
  item: WorkItem
  onOpenAgent?: ((agentId: string) => void) | undefined
}) => {
  if (item.kind === EEntryKind.ToolsRan) {
    return (
      <View style={styles.tools}>
        {item.run.calls.map((call) => (
          <ToolRowView key={call.callId} call={call} onOpenAgent={onOpenAgent} />
        ))}
      </View>
    )
  }
  return <Reasoning text={item.text} live={item.streaming} />
}

export const WorkRowView = ({
  row,
  onOpenAgent,
  hint,
}: {
  row: WorkRow
  hint?: string | undefined
  onOpenAgent?: ((agentId: string) => void) | undefined
}) => {
  const theme = useTheme()
  const now = useClockNow(row.running)
  const elapsed = elapsedOf({
    durationMs: row.durationMs,
    startedAt: row.startedAt,
    endedAt: row.endedAt,
    running: row.running,
    now,
  })
  return (
    <Trace>
      <Step
        icon={row.running ? <Spinner color={theme.mutedForeground} /> : undefined}
        title={labelOf({ row, elapsed })}
        description={row.running && hint !== undefined ? hint : stepsLabelOf(row.stepCount)}
        autoOpen={row.running}
      >
        {row.items.map((item) => (
          <ItemView key={item.id} item={item} onOpenAgent={onOpenAgent} />
        ))}
      </Step>
    </Trace>
  )
}

const styles = StyleSheet.create({
  tools: {
    gap: space(2),
  },
})
