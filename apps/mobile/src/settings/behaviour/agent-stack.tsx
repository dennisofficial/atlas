import { MERGE_POLICY_OPTIONS } from '@dltech/atlas-client/factory'
import {
  CONTEXT_FIELDS,
  IMAGE_MODEL_ITEMS,
  ROUTINE_TIMEZONE_KEY,
  agentSettingsChanges,
  agentSettingsFrom,
  diffChanges,
  factorySettingsChanges,
  factorySettingsFrom,
  fieldValuesFrom,
  routineSettingsFrom,
} from '@dltech/atlas-client/settings'
import {
  type ISpeechSettings,
  speechSettingsChanges,
  speechSettingsFrom,
} from '@dltech/atlas-client/settings'
import {
  ATLAS_SETTINGS,
  ESettingId,
  ESettingKind,
  ESpeechRate,
  ESpeechVoice,
  type SettingDefinition,
} from '@dltech/atlas-core'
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
  const factory = factorySettingsFrom(settings.values)
  const speech = speechSettingsFrom(settings.values)
  const optionsOf = (id: ESettingId) => {
    const row = ATLAS_SETTINGS.find((entry: SettingDefinition) => entry.id === id)
    return row?.kind === ESettingKind.Choice ? row.options : []
  }
  const voiceRow = ATLAS_SETTINGS.find(
    (row: SettingDefinition) => row.id === ESettingId.SpeechVoice,
  )
  const speedRow = ATLAS_SETTINGS.find((row: SettingDefinition) => row.id === ESettingId.SpeechRate)
  const handleSpeech = (next: ISpeechSettings) => {
    void save(speechSettingsChanges({ saved: speech, draft: next }))
  }

  const handleImageModel = (imageModel: (typeof agent)['imageModel']) => {
    void save(agentSettingsChanges({ saved: agent, draft: { ...agent, imageModel } }))
  }
  const handleField = (args: { key: string; next: SettingScalar }) => {
    void save(diffChanges({ saved: fields, draft: { ...fields, [args.key]: args.next } }))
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
      <Section title="Read aloud">
        <ChoiceRow
          label={voiceRow?.label ?? 'Voice'}
          detail={voiceRow?.description}
          value={speech.voice}
          options={optionsOf(ESettingId.SpeechVoice)}
          onChange={(value) => {
            const voice = Object.values(ESpeechVoice).find((entry) => entry === value)
            if (voice !== undefined) handleSpeech({ ...speech, voice })
          }}
        />
        <ChoiceRow
          label={speedRow?.label ?? 'Speed'}
          detail={speedRow?.description}
          value={speech.rate}
          options={optionsOf(ESettingId.SpeechRate)}
          onChange={(value) => {
            const rate = Object.values(ESpeechRate).find((entry) => entry === value)
            if (rate !== undefined) handleSpeech({ ...speech, rate })
          }}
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
      <Section title="Factory">
        <ChoiceRow
          label="Merge policy"
          detail="What a new factory starts with. Each repository of a factory keeps its own."
          value={factory.mergePolicy}
          options={MERGE_POLICY_OPTIONS}
          onChange={(mergePolicy) =>
            void save(factorySettingsChanges({ saved: factory, draft: { mergePolicy } }))
          }
        />
      </Section>
    </SettingsStack>
  )
}
