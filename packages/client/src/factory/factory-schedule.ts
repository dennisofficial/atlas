import {
  ESchedulePreset,
  fieldsOfCron,
  fieldsWithTime,
  cronOfFields,
  timeOfFields,
} from '../routines/routine-schedule-fields'
import { scheduleSummaryOf } from '../routines/routine-schedule'

export enum EJobFrequency {
  Daily = 'daily',
  Weekdays = 'weekdays',
  Mondays = 'mondays',
  Other = 'other',
}

export const JOB_FREQUENCY_OPTIONS: readonly { value: EJobFrequency; label: string }[] = [
  { value: EJobFrequency.Daily, label: 'Every day' },
  { value: EJobFrequency.Weekdays, label: 'Weekdays' },
  { value: EJobFrequency.Mondays, label: 'Mondays' },
]

const SHORT_WORD: Record<Exclude<EJobFrequency, EJobFrequency.Other>, string> = {
  [EJobFrequency.Daily]: 'Daily',
  [EJobFrequency.Weekdays]: 'Weekdays',
  [EJobFrequency.Mondays]: 'Mondays',
}

const MONDAY = 1

export type JobSchedule = { frequency: EJobFrequency; time: string }

const frequencyOf = (fields: ReturnType<typeof fieldsOfCron>): EJobFrequency => {
  if (fields.preset === ESchedulePreset.Daily) return EJobFrequency.Daily
  if (fields.preset === ESchedulePreset.Weekdays) return EJobFrequency.Weekdays
  if (fields.preset === ESchedulePreset.Weekly && fields.weekday === MONDAY) {
    return EJobFrequency.Mondays
  }
  return EJobFrequency.Other
}

export const jobScheduleOf = (cron: string): JobSchedule => {
  const fields = fieldsOfCron(cron)
  const frequency = frequencyOf(fields)
  return { frequency, time: frequency === EJobFrequency.Other ? '' : timeOfFields(fields) }
}

const PRESET: Record<Exclude<EJobFrequency, EJobFrequency.Other>, ESchedulePreset> = {
  [EJobFrequency.Daily]: ESchedulePreset.Daily,
  [EJobFrequency.Weekdays]: ESchedulePreset.Weekdays,
  [EJobFrequency.Mondays]: ESchedulePreset.Weekly,
}

export const jobCronOf = (args: {
  cron: string
  frequency: EJobFrequency
  time: string
}): string => {
  const { cron, frequency, time } = args
  if (frequency === EJobFrequency.Other || time === '') return cron
  const fields = fieldsWithTime(fieldsOfCron(cron), time)
  return cronOfFields({ ...fields, preset: PRESET[frequency], weekday: MONDAY })
}

export const jobScheduleShortOf = (cron: string): string => {
  const { frequency, time } = jobScheduleOf(cron)
  if (frequency === EJobFrequency.Other) return scheduleSummaryOf(cron)
  return `${SHORT_WORD[frequency]} · ${time}`
}
