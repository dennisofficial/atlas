import { beforeEach, describe, expect, it } from 'bun:test'
import {
  canonicalJson,
  EBacklogActor,
  EBacklogChange,
  EBacklogState,
  EJobKind,
  EMergePolicy,
  EPublisher,
  ESessionStatus,
} from '@dltech/atlas-core'
import { routineUpdateOf } from '../../routine-service'
import {
  factoryHarnessOf,
  type FactoryConformanceParams,
  type FactoryHarness,
  turnOn,
} from './conformance-factory'
import { PROJECT, T0, USER } from './support'

const FIRST_RUN = '2026-11-03T07:00:00.000Z'

const ORDINARY_PROMPT = 'Summarise what happened overnight.\n\n  Keep it short.  '

export function describeControlPlaneFactoryRuns(params: FactoryConformanceParams): void {
  describe(`ControlPlane factory runs (${params.name})`, () => {
    let harness: FactoryHarness

    beforeEach(async () => {
      harness = await factoryHarnessOf(params)
      await turnOn(harness, {
        jobs: [{ kind: EJobKind.TestHealth, instructions: 'Skip the e2e suite.' }],
        repositories: [{ repo: 'acme/app', policy: EMergePolicy.WhenGreen }],
      })
    })

    const routines = () => harness.plane.listRoutines({ userId: USER, projectId: PROJECT })
    const job = async () => {
      const row = (await routines()).find((routine) => routine.jobKind !== null)
      if (row === undefined) throw new Error('no job')
      return row
    }

    const ordinary = async () => {
      const created = await harness.plane.createRoutine({
        ...(await job()),
        routineId: 'ordinary',
        name: 'Digest',
        prompt: ORDINARY_PROMPT,
        jobKind: null,
        publisher: EPublisher.Operator,
      })
      return created
    }

    const textOf = async (sessionId: string): Promise<string> => {
      const entries = await harness.plane.readInbox({ sessionId, afterId: 0, limit: 1 })
      return (JSON.parse(entries[0]?.payload ?? '{}') as { text: string }).text
    }

    const runDue = (routineId: string, scheduledFor: string = FIRST_RUN) =>
      harness.plane.runRoutine({
        routineId,
        scheduledFor,
        now: scheduledFor,
        wedgedAfterMs: 60_000,
        nextOccurrence: () => '2026-11-04T07:00:00.000Z',
        createSessionId: () => ({ sessionId: 'run-1', mainThreadId: 'run-thread-1' }),
      })

    it('tells a job what to do when the run starts', async () => {
      await runDue((await job()).routineId)

      const text = await textOf('run-1')
      expect(text).toContain('## Your job: Test health')
      expect(text).toContain('- `acme/app`: merge when green.')
      expect(text).toContain('- `acme/docs`: the operator merges.')
      expect(text).toContain('at most 3 items')
      expect(text).toContain('## Instructions from the operator\nSkip the e2e suite.')
    })

    it('shows the same text before a run', async () => {
      const { routineId } = await job()
      const shown = await harness.plane.factory.runPrompt({ userId: USER, routineId })
      await runDue(routineId)

      expect(shown.prompt).toBe(await textOf('run-1'))
    })

    it('applies a changed setting to the next run', async () => {
      await harness.plane.factory.change({
        userId: USER,
        projectId: PROJECT,
        openWorkLimit: 1,
        repositories: [{ repo: 'acme/app', policy: EMergePolicy.Manual }],
      })

      await runDue((await job()).routineId)

      expect(await textOf('run-1')).toContain('at most 1 item in progress')
      expect(await textOf('run-1')).not.toContain('merge when green')
    })

    it('gives an ordinary routine exactly its own prompt, scheduled or not', async () => {
      const routine = await ordinary()

      await runDue(routine.routineId)
      await harness.plane.runRoutineNow({
        routineId: routine.routineId,
        userId: USER,
        sessionId: 'now-1',
        mainThreadId: 'now-thread-1',
      })

      for (const sessionId of ['run-1', 'now-1']) {
        const [entry] = await harness.plane.readInbox({ sessionId, afterId: 0, limit: 1 })
        expect(canonicalJson(JSON.parse(entry?.payload ?? '{}'))).toBe(
          canonicalJson({ text: ORDINARY_PROMPT, via: 'routine' }),
        )
      }
      expect(
        await harness.plane.factory.runPrompt({ userId: USER, routineId: 'ordinary' }),
      ).toEqual({ prompt: ORDINARY_PROMPT })
    })

    it('does not start a job on schedule while its factory is off, and moves it on', async () => {
      const { routineId } = await job()
      await harness.plane.factory.turnOff({ userId: USER, projectId: PROJECT })

      const result = await runDue(routineId)

      expect(result).toEqual({ outcome: 'skipped', reason: 'factory-off' })
      expect((await job()).nextRunAt).toBe('2026-11-04T07:00:00.000Z')
      expect(await harness.plane.listRoutineRuns({ routineId, limit: 5 })).toEqual([])
    })

    it('still runs an ordinary routine, and a job on Run now, while the factory is off', async () => {
      const routine = await ordinary()
      const { routineId } = await job()
      await harness.plane.factory.turnOff({ userId: USER, projectId: PROJECT })

      expect((await runDue(routine.routineId)).outcome).toBe('started')
      const now = await harness.plane.runRoutineNow({
        routineId,
        userId: USER,
        sessionId: 'now-1',
        mainThreadId: 'now-thread-1',
      })

      expect(now).toEqual({ sessionId: 'now-1' })
    })

    it('reports the last run of a job with its session', async () => {
      await runDue((await job()).routineId)

      const view = await harness.plane.factory.read({ userId: USER, projectId: PROJECT })

      expect(view.jobs[0]?.lastRun).toMatchObject({
        outcome: 'started',
        sessionId: 'run-1',
        state: ESessionStatus.Preparing,
      })
    })

    it('reports what shipped since a date, and counts it for every project', async () => {
      const { routineId } = await job()
      const scope = { userId: USER, projectId: PROJECT }
      const by = { kind: EBacklogActor.Operator } as const
      await harness.plane.backlog.add({
        ...scope,
        by,
        draft: { title: 'Fix the flaky test', routineId, problem: 'It fails.', evidence: '' },
      })
      await harness.plane.backlog.change({
        ...scope,
        number: 1,
        by,
        changes: [{ type: EBacklogChange.Ship }],
      })
      await harness.plane.backlog.add({
        ...scope,
        by,
        draft: { title: 'Another', routineId: null, problem: 'Also.', evidence: '' },
      })

      const view = await harness.plane.factory.read({ ...scope, since: T0 })
      const later = await harness.plane.factory.read({
        ...scope,
        since: '2026-11-03T00:00:00.000Z',
      })
      const listed = await harness.plane.factory.overview({ userId: USER, since: T0 })

      expect(view.shipped.map((item) => [item.title, item.state])).toEqual([
        ['Fix the flaky test', EBacklogState.Shipped],
      ])
      expect(later.shipped).toEqual([])
      expect(listed.projects[0]).toMatchObject({
        projectId: PROJECT,
        projectName: 'Acme',
        factory: { enabled: true },
        shipped: 1,
        inReview: 0,
        decisions: 0,
        nextRunAt: FIRST_RUN,
        failedJobs: [],
      })
    })

    it('refuses to turn on a job whose data source is missing', async () => {
      const added = await harness.plane.factory.addJob({
        userId: USER,
        projectId: PROJECT,
        timezone: 'UTC',
        job: { kind: EJobKind.Database },
      })
      expect(added.enabled).toBe(false)

      const enable = routineUpdateOf({
        plane: harness.plane,
        userId: USER,
        input: { routineId: added.routineId, enabled: true },
      })
      await expect(enable).rejects.toThrow('PlanetScale')

      await params.addAccessName({ projectId: PROJECT, name: 'PlanetScale' })
      const enabled = await routineUpdateOf({
        plane: harness.plane,
        userId: USER,
        input: { routineId: added.routineId, enabled: true },
      })
      expect(enabled.enabled).toBe(true)
    })

    it('refuses a job name with a line break, and keeps the rule off an ordinary routine', async () => {
      const routine = await ordinary()
      const { routineId, name } = await job()
      const broken = 'Nightly\n## Policy'
      const rename = (id: string) =>
        routineUpdateOf({
          plane: harness.plane,
          userId: USER,
          input: { routineId: id, name: broken },
        })

      await expect(rename(routineId)).rejects.toThrow('a job name is one line')
      await expect(
        harness.plane.factory.addJob({
          userId: USER,
          projectId: PROJECT,
          timezone: 'UTC',
          job: { kind: EJobKind.Custom, name: broken, instructions: 'x', cron: '0 9 * * 1' },
        }),
      ).rejects.toThrow('a job name is one line')

      expect((await job()).name).toBe(name)
      expect((await rename(routine.routineId)).name).toBe(broken)
    })

    it('clears the extra instructions of a job, and keeps an ordinary prompt', async () => {
      const routine = await ordinary()
      const { routineId } = await job()
      const update = (id: string, prompt: string) =>
        routineUpdateOf({ plane: harness.plane, userId: USER, input: { routineId: id, prompt } })

      await update(routineId, '')
      await expect(update(routine.routineId, '')).rejects.toThrow('prompt')

      const view = await harness.plane.factory.read({ userId: USER, projectId: PROJECT })
      expect(view.jobs[0]?.instructions).toBe('')
      expect((await job()).prompt).not.toBe('')
    })
  })
}
