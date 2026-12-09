import { fieldsWithTime, type ScheduleFields, timeOfFields } from '@dltech/atlas-client/routines'
import { useState } from 'react'

import { FieldRow } from '../../settings/field-row'
import { formStyles } from './form-styles'

export const TimeOfDayRow = ({
  fields,
  onChange,
}: {
  fields: ScheduleFields
  onChange: (next: ScheduleFields) => void
}) => {
  const [text, setText] = useState(() => timeOfFields(fields))
  const handleChangeText = (next: string) => {
    setText(next)
    const changed = fieldsWithTime(fields, next)
    if (changed !== fields) onChange(changed)
  }
  return (
    <FieldRow
      label="At"
      placeholder="HH:MM"
      value={text}
      onChangeText={handleChangeText}
      autoCorrect={false}
      keyboardType="numbers-and-punctuation"
      maxLength={5}
      style={formStyles.mono}
    />
  )
}
