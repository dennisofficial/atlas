import { beforeEach, describe, expect, it } from 'bun:test'
import {
  EDataSource,
  EJobKind,
  EMergePolicy,
  encodeSettingValue,
  EPublisher,
  FACTORY_MERGE_POLICY_SETTING,
} from '@dltech/atlas-core'

import type { ControlStorePort } from '../../port'
import type { ConformanceParams } from './conformance'
import { type Harness, makeHarness, PROJECT, USER } from './support'

export type FactoryConformanceParams = ConformanceParams & {
  setProjectRepos: (params: { projectId: string; repos: string[] }) => Promise<void>
  addAccessName: (params: { projectId: string; name: string }) => Promise<void>
  setUserSetting: (params: { userId: string; key: string; value: string }) => Promise<void>
}

const REPO = 'acme/app'
const SECOND = 'acme/docs'

export const DEFAULT_JOBS = [
  { kind: EJobKind.TestHealth },
  { kind: EJobKind.Dependencies },
  { kind: EJobKind.Simplify },
  { kind: EJobKind.Docs, enabled: false },
]

export type FactoryHarness = Harness & { store: ControlStorePort }

export const factoryHarnessOf = async (
  params: FactoryConformanceParams,
): Promise<FactoryHarness> => {
  await params.reset()
  const store = params.makeStore()
  const harness = makeHarness(store)
  await params.seedProject({ projectId: PROJECT, name: 'Acme' })
  await params.setProjectRepos({ projectId: PROJECT, repos: [REPO, SECOND] })
  return { ...harness, store }
}

export const turnOn = (
  harness: Harness,
  input: Partial<Parameters<Harness['plane']['factory']['turnOn']>[0]> = {},
) =>
  harness.plane.factory.turnOn({
    userId: USER,
    projectId: PROJECT,
    timezone: 'UTC',
    jobs: DEFAULT_JOBS,
    ...input,
  })

export function describeControlPlaneFactory(params: FactoryConformanceParams): void {
  describe(`ControlPlane factory (${params.name})`, () => {
    let harness: FactoryHarness

    beforeEach(async () => {
      harness = await factoryHarnessOf(params)
    })

    const routines = () => harness.plane.listRoutines({ userId: USER, projectId: PROJECT })
    const kinds = async () => (await routines()).map((row) => row.jobKind).toSorted()

    it('turns on with the listed jobs, as the Atlas bot, off jobs not created', async () => {
      const view = await turnOn(harness)

      expect(view.factory).toEqual({ enabled: true })
      expect(view.openWorkLimit).toBe(3)
      expect(view.repositories).toEqual([
        { repo: REPO, policy: EMergePolicy.Manual },
        { repo: SECOND, policy: EMergePolicy.Manual },
      ])
      expect(view.jobs.map((job) => job.routine.name)).toEqual([
        'Test health',
        'Dependencies',
        'Simplify',
      ])
      const [first] = view.jobs
      expect(first?.routine.publisher).toBe(EPublisher.AtlasBot)
      expect(first?.routine.cron).toBe('0 7 * * *')
      expect(first?.nextRunAt).toBe('2026-11-03T07:00:00.000Z')
      expect(first?.instructions).toBe('')
      expect(first?.lastRun).toBeNull()
    })

    it('gives one set of jobs when turned on twice, one after the other or at once', async () => {
      const jobs = [
        ...DEFAULT_JOBS,
        { kind: EJobKind.Custom, name: 'Changelog', instructions: 'Write it.', cron: '0 1 * * *' },
      ]
      await Promise.all([turnOn(harness, { jobs }), turnOn(harness, { jobs })])
      await turnOn(harness, { jobs })

      expect(await kinds()).toEqual([
        EJobKind.Custom,
        EJobKind.Dependencies,
        EJobKind.Simplify,
        EJobKind.TestHealth,
      ])
    })

    it('starts a new factory with the personal merge policy, and keeps a chosen one', async () => {
      await params.setUserSetting({
        userId: USER,
        key: FACTORY_MERGE_POLICY_SETTING,
        value: encodeSettingValue(EMergePolicy.WhenGreen),
      })

      const view = await turnOn(harness, {
        repositories: [{ repo: SECOND, policy: EMergePolicy.Manual }],
        openWorkLimit: null,
      })

      expect(view.repositories).toEqual([
        { repo: REPO, policy: EMergePolicy.WhenGreen },
        { repo: SECOND, policy: EMergePolicy.Manual },
      ])
      expect(view.openWorkLimit).toBeNull()
    })

    it('refuses a policy for a repository the project does not have', async () => {
      const refused = turnOn(harness, {
        repositories: [{ repo: 'acme/other', policy: EMergePolicy.WhenGreen }],
      })

      await expect(refused).rejects.toThrow('not a repository of this project')
      expect(await kinds()).toEqual([])
    })

    it('leaves a job off while its data source is missing', async () => {
      const jobs = [{ kind: EJobKind.ProductionErrors }, { kind: EJobKind.Database }]
      await params.addAccessName({ projectId: PROJECT, name: 'PostHog EU' })

      const view = await turnOn(harness, { jobs })

      expect(view.missingSources).toEqual([EDataSource.Planetscale])
      expect(await kinds()).toEqual([EJobKind.ProductionErrors])
    })

    it('keeps the jobs when turned off, and shows no next run', async () => {
      await turnOn(harness)

      const off = await harness.plane.factory.turnOff({ userId: USER, projectId: PROJECT })

      expect(off.factory).toEqual({ enabled: false })
      expect(off.jobs.map((job) => [job.routine.enabled, job.nextRunAt])).toEqual([
        [true, null],
        [true, null],
        [true, null],
      ])
    })

    it('moves a missed run forward when turned on again', async () => {
      await turnOn(harness)
      await harness.plane.factory.turnOff({ userId: USER, projectId: PROJECT })
      harness.setNow('2026-11-05T12:00:00.000Z')

      const view = await turnOn(harness, { jobs: [] })

      expect(view.jobs[0]?.nextRunAt).toBe('2026-11-06T07:00:00.000Z')
    })

    it('has no settings to change before it is turned on', async () => {
      const change = harness.plane.factory.change({
        userId: USER,
        projectId: PROJECT,
        openWorkLimit: 2,
      })

      await expect(change).rejects.toThrow('no factory')
    })

    it('changes the merge policy and the limit', async () => {
      await turnOn(harness)

      const view = await harness.plane.factory.change({
        userId: USER,
        projectId: PROJECT,
        repositories: [{ repo: REPO, policy: EMergePolicy.WhenGreen }],
        openWorkLimit: 5,
      })

      expect(view.openWorkLimit).toBe(5)
      expect(view.repositories[0]?.policy).toBe(EMergePolicy.WhenGreen)
    })

    it('adds one job for each template, and any number of custom ones', async () => {
      await turnOn(harness)
      const add = (job: { kind: EJobKind; name?: string; instructions?: string; cron?: string }) =>
        harness.plane.factory.addJob({
          userId: USER,
          projectId: PROJECT,
          timezone: 'UTC',
          job,
        })

      await add({ kind: EJobKind.Speed })
      await expect(add({ kind: EJobKind.Speed })).rejects.toThrow('already has')
      const custom = { kind: EJobKind.Custom, instructions: 'Go.', cron: '0 1 * * *' }
      await add({ ...custom, name: 'One' })
      const second = await add({ ...custom, name: 'Two' })

      expect(second.jobKind).toBe(EJobKind.Custom)
      expect((await kinds()).filter((kind) => kind === EJobKind.Custom)).toHaveLength(2)
    })

    it('is reachable only by the owner of the project', async () => {
      const stranger = { userId: 'user-2', projectId: PROJECT }

      await expect(harness.plane.factory.read(stranger)).rejects.toThrow('project not found')
      await expect(turnOn(harness, stranger)).rejects.toThrow('project not found')
    })

    it('announces the project to open screens', async () => {
      const before = await params.routineChanges(PROJECT)

      await turnOn(harness)
      await harness.plane.factory.turnOff({ userId: USER, projectId: PROJECT })

      expect(await params.routineChanges(PROJECT)).toBeGreaterThan(before + 1)
    })

    it('shows a project without a factory with what turning it on would apply', async () => {
      const view = await harness.plane.factory.read({ userId: USER, projectId: PROJECT })

      expect(view).toMatchObject({ factory: null, openWorkLimit: 3, jobs: [], shipped: [] })
      expect(view.repositories.map((entry) => entry.policy)).toEqual([
        EMergePolicy.Manual,
        EMergePolicy.Manual,
      ])
    })
  })
}
