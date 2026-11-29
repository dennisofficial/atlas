'use client'

import { qualityFieldsOf } from '@dltech/atlas-client/settings'
import { QUALITY_POLICY_DESCRIPTORS } from '@dltech/atlas-plugin-quality/core'

import type { SettingChanges, SettingValues } from '@/lib/cloud-settings'

import type { AutosaveRun } from '../../layout/use-autosave'
import { SettingsStack } from '../../settings-layout'
import { SettingFieldsEditor } from '../setting-fields-editor'

const FIELDS = qualityFieldsOf(QUALITY_POLICY_DESCRIPTORS)

export function QualityStack({
  values,
  save,
  run,
}: {
  values: SettingValues
  save: (changes: SettingChanges) => Promise<void>
  run: AutosaveRun
}) {
  return (
    <SettingsStack
      title="Code quality"
      description="An advisory review after each file write. It never blocks or reverts a write."
    >
      <SettingFieldsEditor
        values={values}
        save={save}
        run={run}
        title="Review"
        description="Turn the review on, then choose which policies it applies."
        fields={FIELDS}
      />
    </SettingsStack>
  )
}
