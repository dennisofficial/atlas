import { CardList, CardRow, ETextTone, Spinner, useTheme } from '@dltech/atlas-ui-native'
import { Pressable } from 'react-native'

import { NoteRow } from '../../settings/note-row'
import { handleOpenFactorySession } from '../use-factory-run-now'
import { FactoryRunRow, type TFactoryRunLine } from './factory-run-row'

export const FactoryRunList = ({
  runs,
  failed,
  showsJob = false,
  onRetry,
}: {
  runs: readonly TFactoryRunLine[] | null
  failed: boolean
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
        <FactoryRunRow
          key={run.runId}
          run={showsJob ? run : { ...run, jobName: undefined }}
          onOpenSession={handleOpenFactorySession}
        />
      ))}
    </CardList>
  )
}
