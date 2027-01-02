import { CardList, CardRow, ETextTone, Spinner, useTheme } from '@dltech/atlas-ui-native'
import { Pressable } from 'react-native'

import { openSession } from '../navigation/open-session'
import { NoteRow } from '../settings/note-row'
import { RunRow, type TRunLine } from './run-row'

export const RunList = ({
  runs,
  failed,
  timeZone,
  showsJob = false,
  onRetry,
}: {
  runs: readonly TRunLine[] | null
  failed: boolean
  timeZone: string
  showsJob?: boolean
  onRetry: () => void
}) => {
  const theme = useTheme()
  return (
    <CardList>
      {failed ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Try again" onPress={onRetry}>
          <NoteRow
            text="Runs could not be loaded. Tap to try again."
            tone={ETextTone.Destructive}
          />
        </Pressable>
      ) : null}
      {runs === null && !failed ? (
        <CardRow>
          <Spinner color={theme.primary} size={16} />
        </CardRow>
      ) : null}
      {runs !== null && runs.length === 0 ? <NoteRow text="No runs yet." /> : null}
      {(runs ?? []).map((run) => (
        <RunRow
          key={run.runId}
          run={showsJob ? run : { ...run, jobName: undefined }}
          timeZone={timeZone}
          onOpenSession={openSession}
        />
      ))}
    </CardList>
  )
}
