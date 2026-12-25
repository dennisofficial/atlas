import { EEntryKind, failuresLabelOf } from '@dltech/atlas-client/transcript'
import { space } from '@dltech/atlas-ui/tokens'
import {
  ETextRole,
  ETextTone,
  Icon,
  Reasoning,
  Step,
  Text,
  Trace,
  useTheme,
  Spinner,
} from '@dltech/atlas-ui-native'
import { CircleX } from 'lucide-react-native'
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

const descriptionOf = (args: { row: WorkRow; hint: string | undefined }): string => {
  if (!args.row.running) return args.row.summary.actions
  return args.hint ?? args.row.summary.live ?? args.row.summary.actions
}

const Failures = ({ count }: { count: number }) => {
  const theme = useTheme()
  return (
    <View style={styles.failures} accessibilityLabel={failuresLabelOf(count)}>
      <Icon icon={CircleX} color={theme.destructive} size={14} />
      <Text size={ETextRole.Sm} tone={ETextTone.Destructive} selectable>
        {count}
      </Text>
    </View>
  )
}

const ItemView = ({
  item,
  sessionId,
  onOpenAgent,
}: {
  item: WorkItem
  sessionId: string | undefined
  onOpenAgent?: ((agentId: string) => void) | undefined
}) => {
  if (item.kind === EEntryKind.ToolsRan) {
    return (
      <View style={styles.tools}>
        {item.run.calls.map((call) => (
          <ToolRowView
            key={call.callId}
            call={call}
            sessionId={sessionId}
            onOpenAgent={onOpenAgent}
          />
        ))}
      </View>
    )
  }
  return <Reasoning text={item.text} live={item.streaming} />
}

export const WorkRowView = ({
  row,
  sessionId,
  onOpenAgent,
  hint,
}: {
  row: WorkRow
  sessionId: string | undefined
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
        description={descriptionOf({ row, hint })}
        autoOpen={row.running && row.startsCollapsed !== true}
        trailing={row.summary.failures > 0 ? <Failures count={row.summary.failures} /> : undefined}
      >
        {row.items.map((item) => (
          <ItemView key={item.id} item={item} sessionId={sessionId} onOpenAgent={onOpenAgent} />
        ))}
      </Step>
    </Trace>
  )
}

const styles = StyleSheet.create({
  tools: {
    gap: space(2),
  },
  failures: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(1),
  },
})
