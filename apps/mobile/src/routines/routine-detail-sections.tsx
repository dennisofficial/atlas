import {
  dateAt,
  type ERoutineState,
  type RoutineCurrentRun,
  type RoutineModelLine,
  relativeOf,
  ROUTINE_PUBLISHER_LABEL,
  routinePublisherLabelOf,
  routineScheduleLineOf,
} from '@dltech/atlas-client/routines'
import { isRoutineFinished, type Routine, type RoutineRunRow } from '@dltech/atlas-protocol'
import { CardRow, ETextRole, ETextTone, Spinner, Text, useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { Pressable, StyleSheet, View } from 'react-native'

import { EResourceState } from '../settings/api-resource-state'
import { NoteRow } from '../settings/note-row'
import { ActionRow, EActionTone, NavRow, Section } from '../settings/settings-parts'
import { FactRow } from './fact-row'
import { RoutineRunItem } from './routine-run-item'
import { RoutineStateBadge } from './routine-state-badge'

export const RUN_NOW_NOTE =
  'Run now starts immediately, off schedule, and leaves the next run where it is.'

const FINISHED_NOTE = 'This one-time routine is finished. Edit its schedule to run it again.'

export const RoutineFactsSection = ({
  routine,
  state,
  projectName,
  modelLine,
  now,
}: {
  routine: Routine
  state: ERoutineState
  projectName: string
  modelLine: RoutineModelLine
  now: number
}) => (
  <Section>
    <FactRow label="Status" trailing={<RoutineStateBadge state={state} />} />
    <FactRow
      label="Schedule"
      value={routineScheduleLineOf({ routine, timeZone: routine.timezone })}
      detail={routine.timezone}
    />
    {isRoutineFinished(routine) ? (
      <FactRow label="Next run" value="None" />
    ) : (
      <FactRow
        label="Next run"
        value={dateAt({ iso: routine.nextRunAt, timeZone: routine.timezone })}
        detail={relativeOf({ from: now, to: routine.nextRunAt })}
        mono
      />
    )}
    <FactRow label="Project" value={projectName} />
    <FactRow label={ROUTINE_PUBLISHER_LABEL} value={routinePublisherLabelOf(routine.publisher)} />
    <FactRow label="Model" value={modelLine.label} detail={modelLine.details.join(', ')} />
  </Section>
)

export const RoutineCurrentRunSection = ({
  currentRun,
  onOpenSession,
}: {
  currentRun: RoutineCurrentRun | null
  onOpenSession: (sessionId: string) => void
}) => {
  if (currentRun === null) return null
  return (
    <Section title="Current run">
      <NavRow
        label="Open session"
        detail={currentRun.startedLine}
        onPress={() => onOpenSession(currentRun.sessionId)}
      />
    </Section>
  )
}

export const RoutineActionsSection = ({
  enabled,
  finished,
  running,
  deleting,
  onRunNow,
  onToggleEnabled,
  onEdit,
  onDelete,
}: {
  enabled: boolean
  finished: boolean
  running: boolean
  deleting: boolean
  onRunNow: () => void
  onToggleEnabled: () => void
  onEdit: () => void
  onDelete: () => void
}) => (
  <Section title="Actions" description={finished ? FINISHED_NOTE : RUN_NOW_NOTE}>
    <ActionRow label="Run now" loading={running} onPress={onRunNow} />
    {finished ? null : <ActionRow label={enabled ? 'Pause' : 'Resume'} onPress={onToggleEnabled} />}
    <ActionRow label="Edit routine" onPress={onEdit} />
    <ActionRow
      label="Delete routine"
      tone={EActionTone.Destructive}
      loading={deleting}
      onPress={onDelete}
    />
  </Section>
)

export const RoutinePromptSection = ({ prompt }: { prompt: string }) => (
  <Section title="Prompt">
    <View style={styles.promptBox}>
      <Text size={ETextRole.Sm} selectable style={styles.prompt}>
        {prompt}
      </Text>
    </View>
  </Section>
)

export const RoutineRunsSection = ({
  runs,
  state,
  timeZone,
  onRetry,
  onOpenSession,
}: {
  runs: readonly RoutineRunRow[]
  state: EResourceState
  timeZone: string
  onRetry: () => void
  onOpenSession: (sessionId: string) => void
}) => {
  const theme = useTheme()
  return (
    <Section title="Recent runs">
      {state === EResourceState.Loading ? (
        <CardRow>
          <Spinner color={theme.primary} size={16} />
        </CardRow>
      ) : null}
      {state === EResourceState.Failed ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Try again" onPress={onRetry}>
          <NoteRow
            text="Recent runs could not be loaded. Tap to try again."
            tone={ETextTone.Destructive}
          />
        </Pressable>
      ) : null}
      {state === EResourceState.Ready && runs.length === 0 ? <NoteRow text="No runs yet." /> : null}
      {runs.map((run) => (
        <RoutineRunItem
          key={run.runId}
          run={run}
          timeZone={timeZone}
          onOpenSession={onOpenSession}
        />
      ))}
    </Section>
  )
}

const styles = StyleSheet.create({
  promptBox: {
    paddingHorizontal: space(4),
    paddingVertical: space(3),
  },
  prompt: {
    lineHeight: 20,
  },
})
