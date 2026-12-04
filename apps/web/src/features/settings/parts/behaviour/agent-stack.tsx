'use client'

import { RoutineTimezoneField } from '@/features/routines/routine-timezone-field'
import { deviceTimezone } from '@/features/routines/routine-timezones'
import type { SettingChanges, SettingValues } from '@/lib/cloud-settings'

import { agentSettingsChanges, agentSettingsFrom } from '../../data/personal/agent-settings'
import { fieldValuesFrom } from '../../data/personal/setting-fields'
import { diffChanges } from '../../data/personal/settings-values'
import { routineSettingsChanges, routineSettingsFrom } from '../../data/personal/routine-settings'
import { usePendingSettings } from '../../data/personal/use-autosave-settings'
import { useSettingsDraft } from '../../data/personal/use-settings-draft'
import { CONTEXT_FIELDS } from '../../fixtures/settings-fields'
import { IMAGE_MODEL_ITEMS } from '../../fixtures/settings-images'
import type { AutosaveRun } from '../../layout/use-autosave'
import { SaveFooter, SettingsRow, SettingsSection, SettingsStack } from '../../settings-layout'
import { ChoiceSelect } from '../agent-choice-select'
import { SettingFieldRows } from '../setting-fields'

const TIMEZONE_INPUT_ID = 'agent-routine-timezone'

export function AgentStack({
  values,
  save,
  run,
}: {
  values: SettingValues
  save: (changes: SettingChanges) => Promise<void>
  run: AutosaveRun
}) {
  const agent = usePendingSettings({
    values,
    fromValues: agentSettingsFrom,
    toChanges: agentSettingsChanges,
    save,
    run,
  })
  const fields = usePendingSettings({
    values,
    fromValues: (all) => fieldValuesFrom({ fields: CONTEXT_FIELDS, values: all }),
    toChanges: diffChanges,
    save,
    run,
  })
  const routine = useSettingsDraft({
    values,
    fromValues: routineSettingsFrom,
    toChanges: routineSettingsChanges,
    save,
  })
  const routineDraft = routine.draft

  return (
    <SettingsStack
      title="Agent"
      description="What the agent reads, draws with and starts routines in."
    >
      <SettingsSection title="Images">
        <SettingsRow
          title="Image model"
          description="The model image_generate uses when the agent names none. Only models that support Zero Data Retention are listed."
          control={
            <ChoiceSelect
              label="Image model"
              items={IMAGE_MODEL_ITEMS}
              value={agent.value.imageModel}
              onChange={(imageModel) => agent.setValue({ ...agent.value, imageModel })}
            />
          }
        />
      </SettingsSection>
      <SettingsSection title="Context and skills">
        <SettingFieldRows fields={CONTEXT_FIELDS} value={fields.value} onChange={fields.setValue} />
      </SettingsSection>
      <SettingsSection
        title="Routines"
        footer={
          routineDraft.dirty ? (
            <SaveFooter
              dirty={!routine.saving}
              onDiscard={routineDraft.discard}
              onSave={() => void routine.handleSave()}
            />
          ) : undefined
        }
      >
        <SettingsRow
          title={<label htmlFor={TIMEZONE_INPUT_ID}>Default timezone</label>}
          description="New routines open in this zone. A run keeps its wall-clock time in the routine's own zone. Empty means this device's zone."
          control={
            <div className="w-72">
              <RoutineTimezoneField
                id={TIMEZONE_INPUT_ID}
                value={routineDraft.value.timezone}
                placeholder={deviceTimezone()}
                onChange={(timezone) => routineDraft.setValue({ ...routineDraft.value, timezone })}
              />
            </div>
          }
        />
      </SettingsSection>
    </SettingsStack>
  )
}
