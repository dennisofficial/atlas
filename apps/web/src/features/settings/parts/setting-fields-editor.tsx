'use client'

import type { SettingChanges, SettingValues } from '@/lib/cloud-settings'

import { fieldValuesFrom, type SettingField } from '../data/personal/setting-fields'
import { diffChanges } from '../data/personal/settings-values'
import { usePendingSettings } from '../data/personal/use-autosave-settings'
import type { AutosaveRun } from '../layout/use-autosave'
import { SettingsSection } from '../settings-layout'
import { SettingFieldRows } from './setting-fields'

export function SettingFieldsEditor({
  values,
  save,
  run,
  title,
  description,
  fields,
}: {
  values: SettingValues
  save: (changes: SettingChanges) => Promise<void>
  run: AutosaveRun
  title: string
  description?: string
  fields: SettingField[]
}) {
  const { value, setValue } = usePendingSettings({
    values,
    fromValues: (all) => fieldValuesFrom({ fields, values: all }),
    toChanges: diffChanges,
    save,
    run,
  })
  return (
    <SettingsSection title={title} {...(description === undefined ? {} : { description })}>
      <SettingFieldRows fields={fields} value={value} onChange={setValue} />
    </SettingsSection>
  )
}
