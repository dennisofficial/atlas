'use client'

import type { SettingChanges, SettingValues } from '@/lib/cloud-settings'

import { QueryPage } from '../data/personal/query-boundary'
import { ExperimentalSkeleton } from '../skeletons/agent-skeletons'
import { useCloudSettings } from '@/lib/cloud-settings'
import { EXPERIMENTAL_FIELDS } from '../fixtures/settings-fields'
import { SaveStatus } from '../layout/save-status'
import { useAutosave } from '../layout/use-autosave'
import { SettingFieldsEditor } from '../parts/setting-fields-editor'
import { SettingsPage } from '../settings-layout'

const TITLE = 'Experimental'

export function ExperimentalPage() {
  const settings = useCloudSettings()
  return (
    <QueryPage query={settings.query} title={TITLE} skeleton={<ExperimentalSkeleton />}>
      {(values) => <ExperimentalEditor values={values} save={settings.save} />}
    </QueryPage>
  )
}

function ExperimentalEditor({
  values,
  save,
}: {
  values: SettingValues
  save: (changes: SettingChanges) => Promise<void>
}) {
  const { status, run } = useAutosave()
  return (
    <SettingsPage actions={<SaveStatus status={status} />}>
      <SettingFieldsEditor
        values={values}
        save={save}
        run={run}
        title="Planning and pull requests"
        description="Opt-in planning and CI behaviour."
        fields={EXPERIMENTAL_FIELDS}
      />
    </SettingsPage>
  )
}
