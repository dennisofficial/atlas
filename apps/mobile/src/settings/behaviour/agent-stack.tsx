import {
  CONTEXT_FIELDS,
  IMAGE_MODEL_ITEMS,
  ROUTINE_TIMEZONE_KEY,
  agentSettingsChanges,
  agentSettingsFrom,
  fieldChanges,
  fieldValuesFrom,
  routineSettingsFrom,
} from '@dltech/atlas-client/settings'
import type { SettingScalar } from '@dltech/atlas-wire/web'

import { ChoiceRow } from '../choice-row'
import { SaveStatus } from '../save-status'
import { SettingFieldRows } from '../setting-field-rows'
import { Section } from '../settings-parts'
import { useSettings } from '../settings-provider'
import { SettingsStack } from '../settings-stack'
import { TextFieldRow } from '../text-field-row'
import { useSettingSaver } from './use-setting-saver'

const deviceZoneOf = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone

export const AgentStack = () => {
  const settings = useSettings()
  const { status, save } = useSettingSaver()
  const agent = agentSettingsFrom(settings.values)
  const fields = fieldValuesFrom({ fields: CONTEXT_FIELDS, values: settings.values })
  const routine = routineSettingsFrom(settings.values)

  const handleImageModel = (imageModel: (typeof agent)['imageModel']) => {
    void save(agentSettingsChanges({ saved: agent, draft: { ...agent, imageModel } }))
  }
  const handleField = (args: { key: string; next: SettingScalar }) => {
    void save(fieldChanges({ saved: fields, draft: { ...fields, [args.key]: args.next } }))
  }
  const handleZone = (timezone: string) => save({ [ROUTINE_TIMEZONE_KEY]: timezone })

  return (
    <SettingsStack
      title="Agent"
      description="What the agent reads, draws with and starts routines in."
      accessory={<SaveStatus status={status} />}
    >
      <Section title="Images">
        <ChoiceRow
          label="Image model"
          detail="The model image_generate uses when the agent names none. Only models that support Zero Data Retention are listed."
          value={agent.imageModel}
          options={IMAGE_MODEL_ITEMS}
          onChange={handleImageModel}
        />
      </Section>
      <Section title="Context and skills">
        <SettingFieldRows fields={CONTEXT_FIELDS} value={fields} onChange={handleField} />
      </Section>
      <Section title="Routines">
        <TextFieldRow
          label="Default timezone"
          detail="New routines open in this zone. Empty means this device's zone."
          saved={routine.timezone}
          placeholder={deviceZoneOf()}
          onSave={handleZone}
        />
      </Section>
    </SettingsStack>
  )
}
