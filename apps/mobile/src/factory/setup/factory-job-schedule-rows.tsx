import { jobCronOf, jobScheduleOf } from '@dltech/atlas-client/factory'
import { timeOfFields, type ScheduleFields } from '@dltech/atlas-client/routines'

import { ChoiceRow } from '../../settings/choice-row'
import { TimeOfDayRow } from '../../routines/form/time-of-day-row'
import { jobFrequencyOptionsOf, jobTimeFieldsOf, withJobFrequency } from './factory-job-schedule'

export const JobScheduleRows = ({
  cron,
  onChange,
}: {
  cron: string
  onChange: (cron: string) => void
}) => {
  const { frequency } = jobScheduleOf(cron)
  const fields = jobTimeFieldsOf(cron)
  const handleTime = (next: ScheduleFields) =>
    onChange(jobCronOf({ cron, frequency, time: timeOfFields(next) }))

  return (
    <>
      <ChoiceRow
        label="Repeat"
        value={frequency}
        options={jobFrequencyOptionsOf(cron)}
        onChange={(next) => onChange(withJobFrequency({ cron, frequency: next }))}
      />
      {fields === null ? null : <TimeOfDayRow fields={fields} onChange={handleTime} />}
    </>
  )
}
