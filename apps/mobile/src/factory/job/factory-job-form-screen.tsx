import {
  type FactoryJobDraft,
  factoryJobBlockerOf,
  factoryJobDraftOf,
  factoryJobUpdateOf,
} from '@dltech/atlas-client/factory'
import { EJobKind, missingSourceOf } from '@dltech/atlas-core'
import type { FactoryJob, FactoryView } from '@dltech/atlas-protocol'
import { CardList, Spinner, useTheme } from '@dltech/atlas-ui-native'
import { router, Stack } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { alertBacklogFailure } from '../../backlog/backlog-alerts'
import { TabScroll } from '../../layout/tab-scroll'
import { modalCancelOptionsOf } from '../../navigation/modal-cancel'
import { useModalDismissLock } from '../../projects/use-modal-dismiss-lock'
import { notifyRoutinesChanged } from '../../routines/routine-changes'
import { FieldRow } from '../../settings/field-row'
import { FormMessage } from '../../settings/form-message'
import { HeaderAction } from '../../settings/header-action'
import { SwitchRow } from '../../settings/switch-row'
import { EFactoryPage } from '../factory-page-state'
import { FactoryPageStatus } from '../factory-page-status'
import { JobScheduleRows } from '../setup/factory-job-schedule-rows'
import { useFactoryView } from '../use-factory-view'
import { useFactoryClient } from '../use-factory-client'

const JobForm = ({ view, job }: { view: FactoryView; job: FactoryJob }) => {
  const theme = useTheme()
  const client = useFactoryClient()
  const [edited, setEdited] = useState<FactoryJobDraft | null>(null)
  const [saving, setSaving] = useState(false)
  useModalDismissLock(saving)
  const draft = edited ?? factoryJobDraftOf(job)
  const kind = job.routine.jobKind ?? EJobKind.Custom
  const missing = missingSourceOf({ kind, missing: view.missingSources })
  const blocker = factoryJobBlockerOf({ draft, kind, missing })
  const custom = kind === EJobKind.Custom
  const handleChange = (patch: Partial<FactoryJobDraft>) => setEdited({ ...draft, ...patch })

  const handleSave = async () => {
    const update = factoryJobUpdateOf({ job, draft })
    if (update === null) return router.back()
    if (client === null) return
    setSaving(true)
    try {
      await client.updateJob(update)
      notifyRoutinesChanged()
      router.back()
    } catch (error) {
      setSaving(false)
      alertBacklogFailure({ title: `Could not save ${job.routine.name}`, error })
    }
  }

  return (
    <>
      <Stack.Screen
        options={{ title: job.routine.name, ...modalCancelOptionsOf({ disabled: saving }) }}
      />
      <HeaderAction
        label="Save"
        accessibilityLabel="Save job"
        symbol="checkmark"
        disabled={saving || blocker !== null}
        onPress={() => void handleSave()}
      />
      {saving ? (
        <View style={styles.spinner}>
          <Spinner color={theme.primary} size={20} />
        </View>
      ) : null}
      <CardList>
        <SwitchRow
          label="Enabled"
          detail="Runs on its schedule."
          value={draft.enabled}
          disabled={missing !== null && !draft.enabled}
          onValueChange={(enabled) => handleChange({ enabled })}
        />
        <JobScheduleRows cron={draft.cron} onChange={(cron) => handleChange({ cron })} />
      </CardList>
      <CardList>
        <FieldRow
          label={custom ? 'What the job should do' : 'Extra instructions'}
          hint={custom ? undefined : 'Added to what the template already tells the job.'}
          value={draft.instructions}
          onChangeText={(instructions) => handleChange({ instructions })}
          multiline
          maxLength={20_000}
        />
      </CardList>
      {blocker === null ? null : <FormMessage error text={blocker} />}
    </>
  )
}

export const FactoryJobFormScreen = ({
  projectId,
  routineId,
}: {
  projectId: string
  routineId: string
}) => {
  const factory = useFactoryView(projectId)
  const { view, page } = factory
  const job = view?.jobs.find((entry) => entry.routine.routineId === routineId) ?? null
  return (
    <TabScroll avoidsKeyboard>
      <Stack.Screen options={modalCancelOptionsOf({ disabled: false })} />
      {page === EFactoryPage.Ready && view !== null && job !== null ? (
        <JobForm view={view} job={job} />
      ) : (
        <FactoryPageStatus
          page={page === EFactoryPage.Ready ? EFactoryPage.Failed : page}
          onRetry={factory.reload}
        />
      )}
    </TabScroll>
  )
}

const styles = StyleSheet.create({
  spinner: {
    alignItems: 'center',
  },
})
