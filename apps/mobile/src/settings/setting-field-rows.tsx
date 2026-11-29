import {
  ESettingFieldKind,
  type IFieldValues,
  type ISettingField,
} from '@dltech/atlas-client/settings'
import type { SettingScalar } from '@dltech/atlas-wire/web'

import { ChoiceRow } from './choice-row'
import { SwitchRow } from './switch-row'
import { TextFieldRow } from './text-field-row'

type RangeField = Extract<ISettingField, { kind: ESettingFieldKind.Range }>

const rangeOptionsOf = (field: RangeField) =>
  Array.from({ length: Math.floor((field.max - field.min) / field.step) + 1 }, (_, index) => {
    const value = field.min + index * field.step
    return { value, label: `${value}${field.unit === '%' ? '' : ' '}${field.unit}` }
  })

export const SettingFieldRows = ({
  fields,
  value,
  onChange,
}: {
  fields: readonly ISettingField[]
  value: IFieldValues
  onChange: (args: { key: string; next: SettingScalar }) => void
}) => (
  <>
    {fields.map((field) => {
      if (field.kind === ESettingFieldKind.Toggle) {
        return (
          <SwitchRow
            key={field.key}
            label={field.title}
            detail={field.description}
            value={value[field.key] === true}
            onValueChange={(next) => onChange({ key: field.key, next })}
          />
        )
      }
      if (field.kind === ESettingFieldKind.Choice) {
        return (
          <ChoiceRow
            key={field.key}
            label={field.title}
            detail={field.description}
            value={String(value[field.key] ?? field.fallback)}
            options={field.options}
            onChange={(next) => onChange({ key: field.key, next })}
          />
        )
      }
      if (field.kind === ESettingFieldKind.Range) {
        const stored = value[field.key]
        return (
          <ChoiceRow
            key={field.key}
            label={field.title}
            detail={field.description}
            value={typeof stored === 'number' ? stored : field.fallback}
            options={rangeOptionsOf(field)}
            onChange={(next) => onChange({ key: field.key, next })}
          />
        )
      }
      const stored = value[field.key]
      return (
        <TextFieldRow
          key={field.key}
          label={field.title}
          detail={field.description}
          saved={typeof stored === 'string' ? stored : field.fallback}
          placeholder={field.placeholder}
          onSave={(next) => Promise.resolve(onChange({ key: field.key, next }))}
        />
      )
    })}
  </>
)
