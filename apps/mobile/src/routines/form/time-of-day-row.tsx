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
  const time = timeOfFields(fields)
  const [typed, setTyped] = useState(() => ({ text: time, time }))
  const handleChangeText = (next: string) => {
    const changed = fieldsWithTime(fields, next)
    setTyped({ text: next, time: timeOfFields(changed) })
    if (changed !== fields) onChange(changed)
  }
  return (
    <FieldRow
      label="At"
      placeholder="HH:MM"
      value={typed.time === time ? typed.text : time}
      onChangeText={handleChangeText}
      autoCorrect={false}
      keyboardType="numbers-and-punctuation"
      maxLength={5}
      style={formStyles.mono}
    />
  )
}
