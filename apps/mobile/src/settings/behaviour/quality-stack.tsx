import { fieldChanges, fieldValuesFrom, qualityFieldsOf } from '@dltech/atlas-client/settings'
import { QUALITY_POLICY_DESCRIPTORS } from '@dltech/atlas-plugin-quality/core'
import type { SettingScalar } from '@dltech/atlas-wire/web'

import { SaveStatus } from '../save-status'
import { SettingFieldRows } from '../setting-field-rows'
import { Section } from '../settings-parts'
import { useSettings } from '../settings-provider'
import { SettingsStack } from '../settings-stack'
import { useSettingSaver } from './use-setting-saver'

const FIELDS = qualityFieldsOf(QUALITY_POLICY_DESCRIPTORS)

export const QualityStack = () => {
  const settings = useSettings()
  const { status, save } = useSettingSaver()
  const fields = fieldValuesFrom({ fields: FIELDS, values: settings.values })

  const handleField = (args: { key: string; next: SettingScalar }) => {
    void save(fieldChanges({ saved: fields, draft: { ...fields, [args.key]: args.next } }))
  }

  return (
    <SettingsStack
      title="Code quality"
      description="An advisory review after each file write. It never blocks or reverts a write."
      accessory={<SaveStatus status={status} />}
    >
      <Section
        title="Review"
        description="Turn the review on, then choose which policies it applies."
      >
        <SettingFieldRows fields={FIELDS} value={fields} onChange={handleField} />
      </Section>
    </SettingsStack>
  )
}
