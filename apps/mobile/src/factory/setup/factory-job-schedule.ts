import {
  EJobFrequency,
  JOB_FREQUENCY_OPTIONS,
  jobCronOf,
  jobScheduleOf,
  jobScheduleShortOf,
} from '@dltech/atlas-client/factory'
import { fieldsOfCron, type ScheduleFields } from '@dltech/atlas-client/routines'

export { EJobFrequency }

const DEFAULT_TIME = '09:00'

export const jobFrequencyOptionsOf = (
  cron: string,
): readonly { value: EJobFrequency; label: string }[] =>
  jobScheduleOf(cron).frequency === EJobFrequency.Other
    ? [...JOB_FREQUENCY_OPTIONS, { value: EJobFrequency.Other, label: jobScheduleShortOf(cron) }]
    : JOB_FREQUENCY_OPTIONS

export const withJobFrequency = ({
  cron,
  frequency,
}: {
  cron: string
  frequency: EJobFrequency
}): string => jobCronOf({ cron, frequency, time: jobScheduleOf(cron).time || DEFAULT_TIME })

export const jobTimeFieldsOf = (cron: string): ScheduleFields | null =>
  jobScheduleOf(cron).frequency === EJobFrequency.Other ? null : fieldsOfCron(cron)
