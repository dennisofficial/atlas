import { describe, expect, it } from 'bun:test'

import { EDataSource, EJobKind, EMergePolicy } from '@dltech/atlas-core'

import {
  customJobRefusalOf,
  enabledJobCountOf,
  factoryJobSwitchLockedOf,
  factorySetupBlockerOf,
  factorySetupDraftOf,
  factoryTurnOnInputOf,
  withCustomJobAdded,
  withJobChanged,
  withRepositoryPolicy,
} from '../index'
import { jobOf, viewOf } from './fixtures'

const REPO = 'acme/app'

const inputOf = (draft: Parameters<typeof factoryTurnOnInputOf>[0]['draft']) =>
  factoryTurnOnInputOf({ draft, projectId: 'p1', timezone: 'Europe/London' })

describe('factorySetupDraftOf', () => {
  it('turns on the templates that start on and leaves a missing source off', () => {
    const draft = factorySetupDraftOf(viewOf({ missingSources: [EDataSource.Posthog] }))
    const on = draft.jobs.filter((job) => job.enabled).map((job) => job.kind)

    expect(on).toEqual([EJobKind.TestHealth, EJobKind.Dependencies, EJobKind.Simplify])
    const errors = draft.jobs.find((job) => job.kind === EJobKind.ProductionErrors)
    expect(errors?.missing).toBe(EDataSource.Posthog)
    expect(errors?.enabled).toBe(false)
    expect(draft.openWorkLimit).toBe('3')
  })

  it('keeps what a factory already has: paused jobs stay off and absent templates stay off', () => {
    const draft = factorySetupDraftOf(
      viewOf({
        factory: { enabled: true },
        jobs: [
          jobOf({ kind: EJobKind.TestHealth, enabled: false }),
          jobOf({ kind: EJobKind.Custom, name: 'Changelog', instructions: 'Write it.' }),
        ],
        openWorkLimit: null,
      }),
    )

    expect(draft.jobs.filter((job) => job.enabled).map((job) => job.name)).toEqual(['Changelog'])
    expect(draft.openWorkLimit).toBe('')
  })

  it('says which zone each job it already has runs in', () => {
    const draft = factorySetupDraftOf(viewOf({ factory: { enabled: true }, jobs: [jobOf()] }))

    expect(draft.jobs.map((job) => job.timezone)).toEqual([
      'UTC',
      null,
      null,
      null,
      null,
      null,
      null,
    ])
  })

  it('shows a job that lost its data source as on, so it can be paused', () => {
    const draft = factorySetupDraftOf(
      viewOf({
        factory: { enabled: true },
        jobs: [jobOf({ kind: EJobKind.Database, name: 'Database' })],
        missingSources: [EDataSource.Planetscale],
      }),
    )
    const database = draft.jobs.find((job) => job.kind === EJobKind.Database)
    if (database === undefined) throw new Error('no database job')
    const paused = { ...database, enabled: false }

    expect(database.enabled).toBe(true)
    expect(factoryJobSwitchLockedOf(database)).toBe(false)
    expect(factoryJobSwitchLockedOf(paused)).toBe(false)
    expect(factoryJobSwitchLockedOf({ ...paused, savedEnabled: false })).toBe(true)
    expect(
      inputOf(withJobChanged({ draft, key: database.key, patch: { enabled: false } })).jobs,
    ).toEqual([{ kind: EJobKind.Database, enabled: false }])
  })
})

describe('factoryTurnOnInputOf', () => {
  it('lists only the new jobs that are on', () => {
    const input = inputOf(factorySetupDraftOf(viewOf()))

    expect(input.jobs).toEqual([
      { kind: EJobKind.TestHealth, cron: '0 7 * * *', enabled: true },
      { kind: EJobKind.Dependencies, cron: '0 8 * * *', enabled: true },
      { kind: EJobKind.Simplify, cron: '0 9 * * 1-5', enabled: true },
    ])
    expect(input.openWorkLimit).toBeUndefined()
    expect(input.repositories).toBeUndefined()
    expect(input.timezone).toBe('Europe/London')
  })

  it('leaves an untouched job out, so a paused one stays paused', () => {
    const view = viewOf({
      factory: { enabled: true },
      jobs: [jobOf({ kind: EJobKind.TestHealth, enabled: false })],
    })

    expect(inputOf(factorySetupDraftOf(view)).jobs).toEqual([])
  })

  it('leaves the schedule of an existing job alone unless the operator changed it', () => {
    const view = viewOf({
      factory: { enabled: true },
      jobs: [jobOf({ kind: EJobKind.TestHealth })],
    })
    const draft = factorySetupDraftOf(view)
    const key = draft.jobs[0]?.key ?? ''
    const moved = withJobChanged({ draft, key, patch: { cron: '30 6 * * *' } })
    const paused = withJobChanged({ draft, key, patch: { enabled: false } })

    expect(inputOf(draft).jobs).toEqual([])
    expect(inputOf(paused).jobs).toEqual([{ kind: EJobKind.TestHealth, enabled: false }])
    expect(inputOf(moved).jobs).toEqual([{ kind: EJobKind.TestHealth, cron: '30 6 * * *' }])
  })

  it('sends the state of an existing job only when the operator flipped it', () => {
    const view = viewOf({
      factory: { enabled: true },
      jobs: [
        jobOf({ kind: EJobKind.TestHealth, enabled: false }),
        jobOf({ kind: EJobKind.Custom, name: 'Changelog', instructions: 'Write it.' }),
      ],
    })
    const draft = factorySetupDraftOf(view)
    const [health = '', changelog = ''] = draft.jobs
      .filter((job) => job.routineId !== null)
      .map((job) => job.key)
    const cron = '30 6 * * *'
    const moved = withJobChanged({ draft, key: changelog, patch: { cron } })
    const resumed = withJobChanged({ draft, key: health, patch: { enabled: true, cron } })

    expect(inputOf(moved).jobs).toStrictEqual([{ kind: EJobKind.Custom, name: 'Changelog', cron }])
    expect(inputOf(resumed).jobs).toStrictEqual([
      { kind: EJobKind.TestHealth, enabled: true, cron },
    ])
  })

  it('names a custom job and carries the instructions of a new one', () => {
    const draft = withCustomJobAdded({
      draft: factorySetupDraftOf(viewOf()),
      name: '  Changelog ',
      instructions: ' Write it. ',
    })

    expect(inputOf(draft).jobs?.at(-1)).toEqual({
      kind: EJobKind.Custom,
      name: 'Changelog',
      instructions: 'Write it.',
      cron: '0 9 * * *',
      enabled: true,
    })
  })

  it('sends a changed merge policy and no limit for an empty field', () => {
    const draft = withRepositoryPolicy({
      draft: { ...factorySetupDraftOf(viewOf()), openWorkLimit: ' ' },
      repo: REPO,
      policy: EMergePolicy.WhenGreen,
    })

    expect(inputOf(draft).repositories).toEqual([{ repo: REPO, policy: EMergePolicy.WhenGreen }])
    expect(inputOf(draft).openWorkLimit).toBeNull()
  })
})

describe('what blocks a setup', () => {
  const draft = factorySetupDraftOf(viewOf())
  const off = { ...draft, jobs: draft.jobs.map((job) => ({ ...job, enabled: false })) }

  it('needs a repository to turn the factory on, not to save one that is on', () => {
    const bare = { ...draft, repositories: [] }
    expect(factorySetupBlockerOf({ draft: bare, turningOn: true })).toBe(
      'Connect a repository first.',
    )
    expect(factorySetupBlockerOf({ draft: bare, turningOn: false })).toBeNull()
  })

  it('needs a job on to turn the factory on, not to save one that is on', () => {
    expect(enabledJobCountOf(off)).toBe(0)
    expect(factorySetupBlockerOf({ draft: off, turningOn: true })).toBe('Turn on a job first.')
    expect(factorySetupBlockerOf({ draft: off, turningOn: false })).toBeNull()
  })

  it('refuses a limit outside 1 to 50', () => {
    for (const openWorkLimit of ['0', '51', '2.5', 'x']) {
      expect(factorySetupBlockerOf({ draft: { ...draft, openWorkLimit }, turningOn: true })).toBe(
        'The open work limit is a number from 1 to 50.',
      )
    }
    expect(factorySetupBlockerOf({ draft, turningOn: true })).toBeNull()
  })

  it('refuses a custom job without a name or instructions, or with a taken name', () => {
    const refusal = (name: string, instructions = 'Do it.') =>
      customJobRefusalOf({ draft, name, instructions })

    expect(refusal(' ')).toBe('Give the job a name.')
    expect(refusal('Billing', ' ')).toBe('Write what the job should do.')
    expect(refusal('test health')).toBe('That job already exists.')
    expect(refusal('Billing')).toBeNull()
  })
})
