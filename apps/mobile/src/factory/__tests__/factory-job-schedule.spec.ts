import { jobCronOf, jobScheduleOf } from '@dltech/atlas-client/factory'
import { describe, expect, it } from 'bun:test'

import { jobTimeFieldsOf, withJobFrequency } from '../setup/factory-job-schedule'
import { EJobFrequency, jobFrequencyOptionsOf } from '../setup/factory-job-schedule'

describe('the schedule controls of a job', () => {
  it('offers the three frequencies for a job that has one of them', () => {
    expect(jobFrequencyOptionsOf('0 7 * * *').map(({ label }) => label)).toEqual([
      'Every day',
      'Weekdays',
      'Mondays',
    ])
  })

  it('also names the schedule a job has when it is none of the three', () => {
    const options = jobFrequencyOptionsOf('*/15 * * * *')
    expect(options).toHaveLength(4)
    expect(options.at(-1)?.value).toBe(EJobFrequency.Other)
  })

  it('keeps the time when the frequency changes', () => {
    expect(withJobFrequency({ cron: '30 8 * * *', frequency: EJobFrequency.Weekdays })).toBe(
      jobCronOf({ cron: '30 8 * * *', frequency: EJobFrequency.Weekdays, time: '08:30' }),
    )
  })

  it('starts at nine when it leaves a schedule with no time of day', () => {
    const cron = withJobFrequency({ cron: '*/15 * * * *', frequency: EJobFrequency.Daily })
    expect(jobScheduleOf(cron)).toEqual({ frequency: EJobFrequency.Daily, time: '09:00' })
  })

  it('has a time to edit only for a schedule with one time of day', () => {
    expect(jobTimeFieldsOf('30 8 * * *')).toMatchObject({ hour: 8, minute: 30 })
    expect(jobTimeFieldsOf('*/15 * * * *')).toBeNull()
  })
})
