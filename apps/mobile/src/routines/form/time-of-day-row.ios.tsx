import { fieldsWithTime, type ScheduleFields } from '@dltech/atlas-client/routines'
import { CardRow, useIsDark } from '@dltech/atlas-ui-native'
import { DatePicker, Host } from '@expo/ui/swift-ui'
import { datePickerStyle, labelsHidden } from '@expo/ui/swift-ui/modifiers'

import { RowCopy } from '../../settings/row-copy'

const pad = (value: number): string => String(value).padStart(2, '0')

const dateOfFields = (fields: ScheduleFields): Date => {
  const date = new Date()
  date.setHours(fields.hour, fields.minute, 0, 0)
  return date
}

export const TimeOfDayRow = ({
  fields,
  onChange,
}: {
  fields: ScheduleFields
  onChange: (next: ScheduleFields) => void
}) => {
  const dark = useIsDark()
  const handleDateChange = (date: Date) =>
    onChange(fieldsWithTime(fields, `${pad(date.getHours())}:${pad(date.getMinutes())}`))
  return (
    <CardRow>
      <RowCopy label="At" />
      <Host colorScheme={dark ? 'dark' : 'light'} matchContents alignment="trailing">
        <DatePicker
          title="At"
          selection={dateOfFields(fields)}
          displayedComponents={['hourAndMinute']}
          onDateChange={handleDateChange}
          modifiers={[datePickerStyle('compact'), labelsHidden()]}
        />
      </Host>
    </CardRow>
  )
}
