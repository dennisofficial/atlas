'use client'

import { MERGE_POLICY_OPTIONS } from '@dltech/atlas-client/factory'
import { factorySettingsChanges, factorySettingsFrom } from '@dltech/atlas-client/settings'
import type { EMergePolicy } from '@dltech/atlas-core'

import type { SettingChanges, SettingValues } from '@/lib/cloud-settings'

import { usePendingSettings } from '../../data/personal/use-autosave-settings'
import type { ChoiceItem } from '../../fixtures/settings-choice'
import type { AutosaveRun } from '../../layout/use-autosave'
import { SettingsRow, SettingsSection } from '../../settings-layout'
import { ChoiceSelect } from '../agent-choice-select'

const ITEMS: ChoiceItem<EMergePolicy>[] = MERGE_POLICY_OPTIONS.map((option) => ({ ...option }))

export function FactorySettingsSection({
  values,
  save,
  run,
}: {
  values: SettingValues
  save: (changes: SettingChanges) => Promise<void>
  run: AutosaveRun
}) {
  const factory = usePendingSettings({
    values,
    fromValues: factorySettingsFrom,
    toChanges: factorySettingsChanges,
    save,
    run,
  })
  return (
    <SettingsSection title="Factory">
      <SettingsRow
        title="Merge policy for new factories"
        description="The policy each repository starts with when you turn a factory on. Every factory can change it."
        control={
          <ChoiceSelect
            label="Merge policy for new factories"
            items={ITEMS}
            value={factory.value.mergePolicy}
            onChange={(mergePolicy) => factory.setValue({ mergePolicy })}
          />
        }
      />
    </SettingsSection>
  )
}
