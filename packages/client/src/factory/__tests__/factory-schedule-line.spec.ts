import { describe, expect, it } from 'bun:test'

import { factoryJobScheduleLineOf } from '../factory-words'
import { jobOf } from './fixtures'

describe('the line under the name of a job', () => {
  it('is the schedule and the city its clock is in', () => {
    const job = jobOf({ cron: '0 8 * * *' })
    const moved = { ...job, routine: { ...job.routine, timezone: 'America/New_York' } }
    expect(factoryJobScheduleLineOf({ job: moved, factoryOn: true })).toBe(
      'Every day at 08:00 · New York',
    )
  })

  it('says a job is paused', () => {
    const job = jobOf({ enabled: false })
    expect(factoryJobScheduleLineOf({ job, factoryOn: true })).toBe('Paused')
  })

  it('says the factory is off before anything about the job', () => {
    const job = jobOf({ enabled: false })
    expect(factoryJobScheduleLineOf({ job, factoryOn: false })).toBe('Factory is off')
  })
})
