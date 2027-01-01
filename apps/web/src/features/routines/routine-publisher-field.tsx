import {
  ROUTINE_PUBLISHER_LABEL,
  ROUTINE_PUBLISHER_NOTE,
  ROUTINE_PUBLISHER_OPTIONS,
} from '@dltech/atlas-client/routines'
import { publisherOf, type EPublisher } from '@dltech/atlas-core'
import { Field, FieldDescription, FieldLabel } from '@dltech/atlas-ui/components/field'
import { NativeSelect, NativeSelectOption } from '@dltech/atlas-ui/components/native-select'

export function RoutinePublisherField({
  value,
  onChange,
}: {
  value: EPublisher
  onChange: (publisher: EPublisher) => void
}) {
  return (
    <Field>
      <FieldLabel htmlFor="routine-publisher">{ROUTINE_PUBLISHER_LABEL}</FieldLabel>
      <NativeSelect
        id="routine-publisher"
        className="w-full"
        value={value}
        onChange={(event) => onChange(publisherOf(event.target.value))}
      >
        {ROUTINE_PUBLISHER_OPTIONS.map((option) => (
          <NativeSelectOption key={option.value} value={option.value}>
            {option.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <FieldDescription>{ROUTINE_PUBLISHER_NOTE}</FieldDescription>
    </Field>
  )
}
