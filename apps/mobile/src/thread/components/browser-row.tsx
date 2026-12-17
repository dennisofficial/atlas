import { Circle, CircleCheck, CircleX, Globe } from 'lucide-react-native'
import { StyleSheet, View } from 'react-native'

import {
  ETraceStatus,
  Icon,
  Spinner,
  Step,
  Trace,
  TraceLine,
  useTheme,
} from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import type { BrowserActionRow } from '@dltech/atlas-client/transcript'

import type { BrowserRow } from '../rows'

const statusOf = (action: BrowserActionRow): ETraceStatus | undefined => {
  if (action.failed) return ETraceStatus.Error
  if (action.running) return ETraceStatus.Running
  return undefined
}

const IconOfAction = ({ action }: { action: BrowserActionRow }) => {
  const theme = useTheme()
  if (action.running) return <Spinner color={theme.mutedForeground} size={14} />
  if (action.failed) return <Icon icon={CircleX} color={theme.destructive} size={14} />
  if (action.pending) return <Icon icon={Circle} color={theme.mutedForeground} size={14} />
  return <Icon icon={CircleCheck} color={theme.mutedForeground} size={14} />
}

const ActionView = ({ action }: { action: BrowserActionRow }) => {
  return (
    <TraceLine
      icon={<IconOfAction action={action} />}
      title={action.label}
      status={statusOf(action)}
    />
  )
}

export const BrowserRowView = ({ row }: { row: BrowserRow }) => {
  const theme = useTheme()
  const last = row.group.actions.at(-1)
  return (
    <Trace>
      <Step
        icon={
          row.group.running ? (
            <Spinner color={theme.mutedForeground} size={16} />
          ) : (
            <Icon icon={Globe} color={theme.mutedForeground} size={16} />
          )
        }
        title={row.group.title}
        description={last?.label}
        status={
          row.group.failed
            ? ETraceStatus.Error
            : row.group.running
              ? ETraceStatus.Running
              : undefined
        }
        autoOpen={row.open}
      >
        <View style={styles.actions}>
          {row.group.actions.map((action) => (
            <ActionView key={action.callId} action={action} />
          ))}
        </View>
      </Step>
    </Trace>
  )
}

const styles = StyleSheet.create({
  actions: {
    gap: space(1),
  },
})
