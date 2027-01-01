import { describe, expect, it } from 'bun:test'

import { EDataSource, EJobKind, EMergePolicy } from '@dltech/atlas-core'

import {
  customJobRefusalOf,
  enabledJobCountOf,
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
})

describe('factoryTurnOnInputOf', () => {
  it('lists only the new jobs that are on', () => {
    const input = inputOf(factorySetupDraftOf(viewOf()))

    expect(input.jobs).toEqual([
      { kind: EJobKind.TestHealth, cron: '0 7 * * *', enabled: true },
      { kind: EJobKind.Dependencies, cron: '0 8 * * *', enabled: true },
      { kind: EJobKind.Simplify, cron: '0 9 * * 1-5', enabled: true },
    ])
    expect(input.openWorkLimit).toBe(3)
    expect(input.repositories).toEqual([{ repo: REPO, policy: EMergePolicy.Manual }])
    expect(input.timezone).toBe('Europe/London')
  })

  it('sends a paused job as off, or turning on would start it again', () => {
    const view = viewOf({
      factory: { enabled: true },
      jobs: [jobOf({ kind: EJobKind.TestHealth, enabled: false })],
    })

    expect(inputOf(factorySetupDraftOf(view)).jobs).toEqual([
      { kind: EJobKind.TestHealth, enabled: false },
    ])
  })

  it('leaves the schedule of an existing job alone unless the operator changed it', () => {
    const view = viewOf({
      factory: { enabled: true },
      jobs: [jobOf({ kind: EJobKind.TestHealth })],
    })
    const draft = factorySetupDraftOf(view)
    const moved = withJobChanged({
      draft,
      key: draft.jobs[0]?.key ?? '',
      patch: { cron: '30 6 * * *' },
    })

    expect(inputOf(draft).jobs[0]).toEqual({ kind: EJobKind.TestHealth, enabled: true })
    expect(inputOf(moved).jobs[0]).toEqual({
      kind: EJobKind.TestHealth,
      enabled: true,
      cron: '30 6 * * *',
    })
  })

  it('names a custom job and carries the instructions of a new one', () => {
    const draft = withCustomJobAdded({
      draft: factorySetupDraftOf(viewOf()),
      name: '  Changelog ',
      instructions: ' Write it. ',
    })

    expect(inputOf(draft).jobs.at(-1)).toEqual({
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
