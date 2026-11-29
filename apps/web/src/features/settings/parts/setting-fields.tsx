'use client'

import { Input } from '@dltech/atlas-ui/components/input'
import { Switch } from '@dltech/atlas-ui/components/switch'

import {
  ESettingFieldKind,
  type FieldValues,
  type SettingField,
} from '../data/personal/setting-fields'
import { ChoiceSelect } from './agent-choice-select'
import { SettingsRow } from '../settings-layout'
import { SettingRangeControl } from './setting-range-control'

function FieldControl({
  field,
  value,
  onChange,
}: {
  field: SettingField
  value: FieldValues[string]
  onChange: (next: FieldValues[string]) => void
}) {
  switch (field.kind) {
    case ESettingFieldKind.Toggle:
      return <Switch checked={value === true} onCheckedChange={onChange} aria-label={field.title} />
    case ESettingFieldKind.Choice:
      return (
        <ChoiceSelect
          label={field.title}
          items={[...field.options]}
          value={String(value)}
          onChange={onChange}
        />
      )
    case ESettingFieldKind.Range:
      return <SettingRangeControl field={field} value={Number(value)} onCommit={onChange} />
    case ESettingFieldKind.Text:
      return (
        <Input
          aria-label={field.title}
          className="w-72 font-mono text-xs"
          placeholder={field.placeholder ?? String(field.fallback)}
          value={String(value)}
          onChange={(event) => onChange(event.target.value)}
        />
      )
  }
}

export function SettingFieldRows({
  fields,
  value,
  onChange,
}: {
  fields: readonly SettingField[]
  value: FieldValues
  onChange: (next: FieldValues) => void
}) {
  return fields.map((field) => (
    <SettingsRow
      key={field.key}
      title={field.title}
      description={field.description}
      control={
        <FieldControl
          field={field}
          value={value[field.key] ?? field.fallback}
          onChange={(next) => onChange({ ...value, [field.key]: next })}
        />
      }
    />
  ))
}
