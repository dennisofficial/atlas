import { EDataSource, EJobKind } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { factoryJobBlockerOf, factoryJobDraftOf, factoryJobUpdateOf } from '../factory-job-edit'
import { jobOf } from './fixtures'

const job = jobOf({})
const { routineId } = job.routine

describe('the form of one job', () => {
  it('starts from the routine and its extra instructions', () => {
    expect(factoryJobDraftOf(job)).toEqual({
      enabled: job.routine.enabled,
      cron: job.routine.cron,
      instructions: job.instructions,
    })
  })

  it('sends nothing when nothing changed', () => {
    expect(factoryJobUpdateOf({ job, draft: factoryJobDraftOf(job) })).toBeNull()
  })

  it('sends only what changed', () => {
    const draft = { ...factoryJobDraftOf(job), instructions: ' Only the API. ' }
    expect(factoryJobUpdateOf({ job, draft })).toEqual({ routineId, prompt: 'Only the API.' })
    const moved = { ...factoryJobDraftOf(job), cron: '0 10 * * 1', enabled: false }
    expect(factoryJobUpdateOf({ job, draft: moved })).toEqual({
      routineId,
      cron: '0 10 * * 1',
      enabled: false,
    })
  })

  it('asks a custom job for instructions', () => {
    const draft = { ...factoryJobDraftOf(job), instructions: '  ' }
    expect(factoryJobBlockerOf({ draft, kind: EJobKind.Custom, missing: null })).toBe(
      'Write what the job should do.',
    )
    expect(factoryJobBlockerOf({ draft, kind: EJobKind.Docs, missing: null })).toBeNull()
  })

  it('does not turn on a job whose data source is missing', () => {
    const draft = { ...factoryJobDraftOf(job), enabled: true }
    expect(
      factoryJobBlockerOf({ draft, kind: EJobKind.Database, missing: EDataSource.Planetscale }),
    ).toBe('Database needs PlanetScale. Add an access grant or a secret that names it.')
  })

  it('saves a change to a job that was already on when its source went missing', () => {
    const draft = { ...factoryJobDraftOf(job), cron: '0 10 * * *' }
    const missing = EDataSource.Planetscale
    expect(
      factoryJobBlockerOf({ draft, kind: EJobKind.Database, missing, savedEnabled: true }),
    ).toBeNull()
    expect(
      factoryJobBlockerOf({
        draft: { ...draft, enabled: false },
        kind: EJobKind.Database,
        missing,
        savedEnabled: true,
      }),
    ).toBeNull()
  })
})
