import { beforeEach, describe, expect, it } from 'bun:test'
import {
  EBacklogActor,
  EBacklogState,
  EJobKind,
  ESessionStatus,
  ETurnCause,
  toCallId,
  type RecordEventBody,
} from '@dltech/atlas-core'

import {
  type FactoryConformanceParams,
  type FactoryHarness,
  factoryHarnessOf,
  turnOn,
} from './conformance-factory'
import { routineRunsOf } from '../../routine-service'
import { FAILED_TURN } from './conformance-backlog-claim-ends'
import { HOLDER_HOST, mint, PROJECT, said, T0, USER } from './support'

const SCOPE = { userId: USER, projectId: PROJECT }
const LONG_AGO = '2026-10-01T00:00:00.000Z'
const FIRST_RUN = '2026-11-03T07:00:00.000Z'

const decisionAt = (number: number) => ({
  question: `question ${number}`,
  options: ['yes', 'no'],
  recommended: 'yes',
  why: 'why',
  askedBy: null,
  askedAt: new Date(Date.parse(T0) - (100 - number) * 1000).toISOString(),
  answer: null,
})

export function describeControlPlaneFactoryReads(params: FactoryConformanceParams): void {
  describe(`ControlPlane factory reads (${params.name})`, () => {
    let harness: FactoryHarness

    beforeEach(async () => {
      harness = await factoryHarnessOf(params)
    })

    const seedItems = async (args: {
      count: number
      state: EBacklogState
      closedAt: string | null
      projectId?: string
    }) => {
      const projectId = args.projectId ?? PROJECT
      await harness.plane.backlog.add({
        userId: USER,
        projectId,
        by: { kind: EBacklogActor.Operator },
        draft: { title: 'first', routineId: null, problem: 'p', evidence: '' },
      })
      await harness.store.transact(async (tx) => {
        const first = await tx.readBacklogItem({ projectId, number: 1 })
        if (first === undefined) throw new Error('no item to copy')
        const from = await tx.nextBacklogNumber(projectId)
        for (let number = from; number < from + args.count; number += 1) {
          const asked = args.state === EBacklogState.NeedsDecision
          await tx.insertBacklogItem({
            ...first,
            number,
            position: number,
            title: `${args.state} ${number}`,
            state: args.state,
            closedAt: args.closedAt,
            decision: asked ? decisionAt(number) : null,
          })
        }
      })
    }

    const startJobRun = async (): Promise<string> => {
      await turnOn(harness, { jobs: [{ kind: EJobKind.TestHealth }] })
      const [job] = await harness.plane.listRoutines({ userId: USER, projectId: PROJECT })
      const routineId = job?.routineId ?? ''
      await harness.plane.runRoutine({
        routineId,
        scheduledFor: FIRST_RUN,
        now: FIRST_RUN,
        wedgedAfterMs: 60_000,
        nextOccurrence: () => '2026-11-04T07:00:00.000Z',
        createSessionId: () => ({ sessionId: 'run-1', mainThreadId: 'run-thread-1' }),
      })
      return routineId
    }

    const failDispatchOf = (routineId: string, at: string): Promise<void> =>
      harness.store.transact((tx) =>
        tx.insertRoutineRun({
          id: 'failed-run',
          routineId,
          scheduledFor: at,
          outcome: 'failed',
          reason: 'failed: no dispatch',
          at,
        }),
      )

    const appendToRun = async (bodies: readonly RecordEventBody[]): Promise<void> => {
      const { epoch } = await harness.plane.grant({ sessionId: 'run-1', hostId: HOLDER_HOST })
      const from = await harness.plane.head({ threadId: 'run-thread-1' })
      const outcome = await harness.plane.append({
        threadId: 'run-thread-1',
        epoch,
        events: mint({ bodies: [...bodies], epoch, from, threadId: 'run-thread-1' }),
      })
      if (!outcome.ok) throw new Error(JSON.stringify(outcome.refusal))
    }

    const lastRunAndFailures = async () => {
      const view = await harness.plane.factory.read(SCOPE)
      const listed = await harness.plane.factory.overview({ userId: USER, since: T0 })
      return { lastRun: view.jobs[0]?.lastRun, failed: listed.projects[0]?.failedJobs ?? [] }
    }

    it('says why a run failed after it started', async () => {
      await startJobRun()
      await appendToRun(FAILED_TURN)

      const { lastRun, failed } = await lastRunAndFailures()

      expect(lastRun).toMatchObject({
        outcome: 'started',
        state: ESessionStatus.Failed,
        reason: 'boom',
      })
      expect(failed.map((entry) => entry.reason)).toEqual(['boom'])
    })

    it('gives no reason to a run that has not failed', async () => {
      await startJobRun()
      await appendToRun([
        said('go'),
        { type: 'turn-started', turnId: 'turn-1', cause: ETurnCause.Input },
        { type: 'tool-called', callId: toCallId('call-1'), name: 'bash', input: {}, ordinal: 0 },
        { type: 'tool-dispatched', callId: toCallId('call-1'), name: 'bash' },
      ])

      const { lastRun, failed } = await lastRunAndFailures()

      expect(lastRun).toMatchObject({ state: ESessionStatus.RunningTool, reason: null })
      expect(failed).toEqual([])
    })

    it('keeps the reason of a run that could not start', async () => {
      await turnOn(harness, { jobs: [{ kind: EJobKind.TestHealth }] })
      const [job] = await harness.plane.listRoutines({ userId: USER, projectId: PROJECT })
      await failDispatchOf(job?.routineId ?? '', FIRST_RUN)

      const { lastRun, failed } = await lastRunAndFailures()

      expect(lastRun).toMatchObject({ state: null, reason: 'failed: no dispatch' })
      expect(failed.map((entry) => entry.reason)).toEqual(['failed: no dispatch'])
    })

    it('gives each run of a routine its end state, and why it failed', async () => {
      const routineId = await startJobRun()
      await appendToRun(FAILED_TURN)
      await failDispatchOf(routineId, T0)

      const { runs } = await routineRunsOf({ plane: harness.plane, userId: USER, routineId })

      expect(runs.map((run) => [run.sessionId, run.state, run.reason])).toEqual([
        ['run-1', ESessionStatus.Failed, 'boom'],
        [null, null, 'failed: no dispatch'],
      ])
    })

    it('carries the last run of each job that has run, for every project', async () => {
      const routineId = await startJobRun()
      await harness.plane.factory.addJob({
        ...SCOPE,
        timezone: 'UTC',
        job: { kind: EJobKind.Simplify },
      })
      await appendToRun(FAILED_TURN)

      const listed = await harness.plane.factory.overview({ userId: USER, since: T0 })

      expect(listed.projects[0]?.lastRuns).toEqual([
        {
          routineId,
          name: 'Test health',
          runId: expect.any(String),
          at: FIRST_RUN,
          outcome: 'started',
          reason: 'boom',
          sessionId: 'run-1',
          state: ESessionStatus.Failed,
        },
      ])
    })

    it('counts everything that shipped since the date, and lists a part of it', async () => {
      await turnOn(harness, { jobs: [] })
      await seedItems({ count: 3, state: EBacklogState.Shipped, closedAt: LONG_AGO })
      await seedItems({ count: 205, state: EBacklogState.Shipped, closedAt: T0 })

      const view = await harness.plane.factory.read({ ...SCOPE, since: T0 })
      const listed = await harness.plane.factory.overview({ userId: USER, since: T0 })

      expect(listed.projects[0]?.shipped).toBe(205)
      expect(view.shippedTotal).toBe(205)
      expect(view.shipped).toHaveLength(200)
      expect(view.shipped.every((item) => item.closedAt === T0)).toBe(true)
    })

    it('lists the oldest open decisions up to a limit, and says how many there are', async () => {
      await turnOn(harness, { jobs: [] })
      await seedItems({ count: 55, state: EBacklogState.NeedsDecision, closedAt: null })

      const listed = await harness.plane.factory.overview({ userId: USER, since: T0 })

      expect(listed.decisionsTotal).toBe(55)
      expect(listed.projects[0]?.decisions).toBe(55)
      expect(listed.decisions.map((item) => item.number)).toEqual(
        Array.from({ length: 50 }, (_, index) => index + 2),
      )
      expect(listed.decisions[0]).toMatchObject({ projectName: 'Acme' })
    })

    it('reads no work of a project without a factory', async () => {
      await turnOn(harness, { jobs: [] })
      await params.seedProject({ projectId: 'project-2', name: 'Bare' })
      const other = { count: 2, projectId: 'project-2', closedAt: T0 }
      await seedItems({ ...other, state: EBacklogState.Shipped })

      const listed = await harness.plane.factory.overview({ userId: USER, since: T0 })

      expect(listed.projects.map((entry) => [entry.projectName, entry.factory])).toEqual([
        ['Acme', { enabled: true }],
        ['Bare', null],
      ])
      expect(listed.projects[1]).toMatchObject({
        shipped: 0,
        inReview: 0,
        decisions: 0,
        nextRunAt: null,
        failedJobs: [],
        lastRuns: [],
      })
    })
  })
}
