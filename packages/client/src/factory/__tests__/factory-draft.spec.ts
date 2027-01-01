import { EMergePolicy, EDataSource, EJobKind } from '@dltech/atlas-core'
import type { FactoryView } from '@dltech/atlas-protocol'
import { describe, expect, it } from 'bun:test'

import {
  factoryConflictsOf,
  type FactorySetupHeld,
  heldFactoryEditOf,
  rebasedFactoryDraftOf,
} from '../factory-draft'
import {
  type FactorySetupDraft,
  factorySetupDraftOf,
  factoryTurnOnInputOf,
  withCustomJobAdded,
  withJobChanged,
  withRepositoryPolicy,
} from '../factory-setup'
import { jobOf, viewOf } from './fixtures'

const harbor = { repo: 'acme/harbor', policy: EMergePolicy.Manual }
const lumen = { repo: 'acme/lumen', policy: EMergePolicy.Manual }
const health = jobOf({ kind: EJobKind.TestHealth })
const changelog = jobOf({ kind: EJobKind.Custom, name: 'Changelog', instructions: 'Write it.' })
const HEALTH = health.routine.routineId

const draftOf = (over: Partial<FactoryView> = {}): FactorySetupDraft =>
  factorySetupDraftOf(
    viewOf({
      factory: { enabled: true },
      repositories: [harbor, lumen],
      jobs: [health, changelog],
      ...over,
    }),
  )

const edit = (args: {
  fresh: FactorySetupDraft
  held?: FactorySetupHeld | null
  change: (draft: FactorySetupDraft) => FactorySetupDraft
}): FactorySetupHeld => {
  const held = args.held ?? null
  const next = args.change(rebasedFactoryDraftOf({ fresh: args.fresh, held }))
  return heldFactoryEditOf({ fresh: args.fresh, held, next })
}

const inputOf = (draft: FactorySetupDraft) =>
  factoryTurnOnInputOf({ draft, projectId: 'p1', timezone: 'UTC' })

const jobIn = (draft: FactorySetupDraft, key: string) => draft.jobs.find((job) => job.key === key)

const greenHarbor = (draft: FactorySetupDraft) =>
  withRepositoryPolicy({ draft, repo: harbor.repo, policy: EMergePolicy.WhenGreen })

const toggled = (key: string, enabled: boolean) => (draft: FactorySetupDraft) =>
  withJobChanged({ draft, key, patch: { enabled } })

describe('a setup nobody edited', () => {
  it('is the newest view and saves nothing', () => {
    const fresh = draftOf()
    expect(rebasedFactoryDraftOf({ fresh, held: null })).toBe(fresh)
    expect(inputOf(fresh)).toEqual({ projectId: 'p1', timezone: 'UTC', jobs: [] })
  })

  it('saves nothing after an edit that was put back', () => {
    const fresh = draftOf()
    const once = edit({ fresh, change: toggled(HEALTH, false) })
    const back = edit({ fresh, held: once, change: toggled(HEALTH, true) })
    expect(inputOf(rebasedFactoryDraftOf({ fresh, held: back })).jobs).toEqual([])
  })
})

describe('an edited setup over a view another device changed', () => {
  const held = edit({ fresh: draftOf(), change: greenHarbor })

  it('keeps a remote pause and limit and sends only the chosen policy', () => {
    const fresh = draftOf({
      jobs: [jobOf({ kind: EJobKind.TestHealth, enabled: false }), changelog],
      openWorkLimit: 2,
    })
    const draft = rebasedFactoryDraftOf({ fresh, held })

    expect(jobIn(draft, HEALTH)?.enabled).toBe(false)
    expect(draft.openWorkLimit).toBe('2')
    expect(inputOf(draft)).toEqual({
      projectId: 'p1',
      timezone: 'UTC',
      jobs: [],
      repositories: [{ repo: harbor.repo, policy: EMergePolicy.WhenGreen }],
    })
    expect(factoryConflictsOf({ fresh, held }).jobs.size).toBe(0)
  })

  it('keeps a remote schedule of a job the operator paused', () => {
    const paused = edit({ fresh: draftOf(), change: toggled(HEALTH, false) })
    const fresh = draftOf({
      jobs: [jobOf({ kind: EJobKind.TestHealth, cron: '0 11 * * *' }), changelog],
    })
    const draft = rebasedFactoryDraftOf({ fresh, held: paused })

    expect(jobIn(draft, HEALTH)?.cron).toBe('0 11 * * *')
    expect(inputOf(draft).jobs).toEqual([{ kind: EJobKind.TestHealth, enabled: false }])
  })

  it('keeps a remote policy of a repository the operator left alone', () => {
    const fresh = draftOf({
      repositories: [harbor, { ...lumen, policy: EMergePolicy.WhenGreen }],
    })
    const draft = rebasedFactoryDraftOf({ fresh, held })

    expect(draft.repositories.map((entry) => entry.policy)).toEqual([
      EMergePolicy.WhenGreen,
      EMergePolicy.WhenGreen,
    ])
    expect(inputOf(draft).repositories).toEqual([
      { repo: harbor.repo, policy: EMergePolicy.WhenGreen },
    ])
  })

  it('adds a connected repository and drops a removed one with its edit', () => {
    const added = { repo: 'acme/tide', policy: EMergePolicy.Manual }
    const fresh = draftOf({ repositories: [lumen, added] })
    const draft = rebasedFactoryDraftOf({ fresh, held })

    expect(draft.repositories).toEqual([lumen, added])
    expect(inputOf(draft).repositories).toBeUndefined()
  })

  it('adds a job created elsewhere and drops a removed one with its edit', () => {
    const paused = edit({ fresh: draftOf(), change: toggled(changelog.routine.routineId, false) })
    const docs = jobOf({ kind: EJobKind.Docs, name: 'Docs' })
    const fresh = draftOf({ jobs: [health, docs] })
    const draft = rebasedFactoryDraftOf({ fresh, held: paused })

    expect(jobIn(draft, docs.routine.routineId)?.enabled).toBe(true)
    expect(jobIn(draft, changelog.routine.routineId)).toBeUndefined()
    expect(inputOf(draft).jobs).toEqual([])
  })

  it('applies an edit of a template job to the job another device created from it', () => {
    const on = edit({ fresh: draftOf(), change: toggled(EJobKind.Docs, true) })
    const docs = jobOf({ kind: EJobKind.Docs, name: 'Docs', enabled: false, cron: '0 3 * * *' })
    const fresh = draftOf({ jobs: [health, changelog, docs] })
    const draft = rebasedFactoryDraftOf({ fresh, held: on })

    expect(jobIn(draft, docs.routine.routineId)).toMatchObject({
      enabled: true,
      cron: '0 3 * * *',
    })
    expect(inputOf(draft).jobs).toEqual([{ kind: EJobKind.Docs, enabled: true }])
  })

  it('keeps a custom job the operator added', () => {
    const added = edit({
      fresh: draftOf(),
      change: (draft) => withCustomJobAdded({ draft, name: 'Billing', instructions: 'Check it.' }),
    })
    const draft = rebasedFactoryDraftOf({ fresh: draftOf({ openWorkLimit: 2 }), held: added })

    expect(inputOf(draft).jobs).toMatchObject([{ kind: EJobKind.Custom, name: 'Billing' }])
  })
})

describe('what changed elsewhere', () => {
  const remote = () => draftOf({ openWorkLimit: 2 })
  const mine = edit({ fresh: draftOf(), change: (draft) => ({ ...draft, openWorkLimit: '5' }) })

  it('keeps the value of the operator and names the field', () => {
    const fresh = remote()
    expect(rebasedFactoryDraftOf({ fresh, held: mine }).openWorkLimit).toBe('5')
    expect(factoryConflictsOf({ fresh, held: mine }).openWorkLimit).toBe(true)
  })

  it('drops the note once the operator edits that field again', () => {
    const fresh = remote()
    const again = edit({
      fresh,
      held: mine,
      change: (draft) => ({ ...draft, openWorkLimit: '6' }),
    })
    expect(factoryConflictsOf({ fresh, held: again }).openWorkLimit).toBe(false)
    expect(rebasedFactoryDraftOf({ fresh, held: again }).openWorkLimit).toBe('6')
  })

  it('has no note when both chose the same value', () => {
    const fresh = draftOf({ openWorkLimit: 5 })
    expect(factoryConflictsOf({ fresh, held: mine }).openWorkLimit).toBe(false)
  })

  it('keeps a choice made after the remote change, even back to the old value', () => {
    const held = edit({ fresh: draftOf(), change: greenHarbor })
    const paused = draftOf({
      jobs: [jobOf({ kind: EJobKind.TestHealth, enabled: false }), changelog],
    })
    const on = edit({ fresh: paused, held, change: toggled(HEALTH, true) })
    const draft = rebasedFactoryDraftOf({ fresh: paused, held: on })

    expect(jobIn(draft, HEALTH)?.enabled).toBe(true)
    expect(inputOf(draft).jobs).toEqual([{ kind: EJobKind.TestHealth, enabled: true }])
    expect(factoryConflictsOf({ fresh: paused, held: on }).jobs.size).toBe(0)
  })

  it('names the job and the repository both changed', () => {
    const held = edit({
      fresh: draftOf(),
      change: (draft) =>
        greenHarbor(withJobChanged({ draft, key: HEALTH, patch: { cron: '0 4 * * *' } })),
    })
    const fresh = draftOf({
      jobs: [jobOf({ kind: EJobKind.TestHealth, cron: '0 11 * * *' }), changelog],
      repositories: [lumen],
      missingSources: [EDataSource.Posthog],
    })
    const conflicts = factoryConflictsOf({ fresh, held })

    expect([...conflicts.jobs]).toEqual([HEALTH])
    expect(conflicts.repositories.size).toBe(0)
  })

  it('follows a job another device created under the name the operator typed, and says so', () => {
    const added = edit({
      fresh: draftOf(),
      change: (draft) => withCustomJobAdded({ draft, name: 'Billing', instructions: 'Mine.' }),
    })
    const billing = jobOf({ kind: EJobKind.Custom, name: 'Billing', instructions: 'Theirs.' })
    const fresh = draftOf({ jobs: [health, changelog, billing] })
    const draft = rebasedFactoryDraftOf({ fresh, held: added })

    expect(draft.jobs.filter((job) => job.name === 'Billing')).toHaveLength(1)
    expect(inputOf(draft).jobs).toEqual([])
    expect([...factoryConflictsOf({ fresh, held: added }).jobs]).toEqual([
      billing.routine.routineId,
    ])
  })
})
