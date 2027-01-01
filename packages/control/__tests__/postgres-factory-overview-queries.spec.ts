import { describe, expect, it } from 'bun:test'
import { EBacklogActor, EJobKind } from '@dltech/atlas-core'
import { useTestDatabase } from '@dltech/atlas-db/testing'

import { ControlPlane } from '../src/control-plane'
import { PostgresControlStore } from '../src/postgres'
import { captureQueries, type CapturedQuery } from './capture-queries.fixture'

const testDb = useTestDatabase()

const USER = 'fqo-user'
const T0 = '2026-11-02T12:00:00.000Z'
const FIRST_RUN = '2026-11-03T07:00:00.000Z'

const seedProject = async (projectId: string): Promise<void> => {
  await testDb().pool.query(
    `INSERT INTO "public"."Project" ("id", "name", "ownerUserId", "repo", "createdAt", "updatedAt")
     VALUES ($1, $1, $2, 'acme/app', now(), now())`,
    [projectId, USER],
  )
}

const seedFactory = async (args: { plane: ControlPlane; projectId: string }): Promise<void> => {
  const { plane, projectId } = args
  const scope = { userId: USER, projectId }
  await seedProject(projectId)
  const view = await plane.factory.turnOn({
    ...scope,
    timezone: 'UTC',
    jobs: [{ kind: EJobKind.TestHealth }, { kind: EJobKind.Dependencies }],
  })
  for (const { routine } of view.jobs) {
    await plane.runRoutine({
      routineId: routine.routineId,
      scheduledFor: FIRST_RUN,
      now: FIRST_RUN,
      wedgedAfterMs: 60_000,
      nextOccurrence: () => '2026-11-04T07:00:00.000Z',
      createSessionId: () => ({
        sessionId: `${routine.routineId}-run`,
        mainThreadId: `${routine.routineId}-thread`,
      }),
    })
  }
  await plane.backlog.add({
    ...scope,
    by: { kind: EBacklogActor.Operator },
    draft: {
      title: 'work',
      routineId: view.jobs[0]?.routine.routineId ?? null,
      problem: 'p',
      evidence: '',
    },
  })
  await testDb().pool.query(
    `UPDATE "public"."BacklogItem" SET "state" = 'needs-decision', "decision" = $2 WHERE "projectId" = $1`,
    [
      projectId,
      JSON.stringify({
        question: 'Which one?',
        options: ['a', 'b'],
        recommended: 'a',
        why: 'why',
        askedBy: null,
        askedAt: T0,
        answer: null,
      }),
    ],
  )
}

const queriesOfOverview = async (projects: number): Promise<CapturedQuery[]> => {
  await testDb().pool.query(
    `INSERT INTO "public"."User" ("id", "email", "name", "createdAt", "updatedAt")
     VALUES ($1, 'fqo@example.com', 'Factory', now(), now()) ON CONFLICT DO NOTHING`,
    [USER],
  )
  const plane = new ControlPlane({ store: new PostgresControlStore(testDb().db), clock: () => T0 })
  for (let index = 0; index < projects; index += 1) {
    await seedFactory({ plane, projectId: `fqo-${index}` })
  }
  await seedProject('fqo-bare')
  const capture = captureQueries()
  const listed = await plane.factory.overview({ userId: USER })
  const queries = capture.stop()
  await plane.viewCatchUpIdle()
  expect(listed.projects).toHaveLength(projects + 1)
  expect(listed.projects.filter((entry) => entry.nextRunAt !== null)).toHaveLength(projects)
  expect(listed.decisions).toHaveLength(projects)
  expect(listed.decisions.every((item) => item.routineName !== null)).toBe(true)
  return queries
}

describe('the queries of the factory overview', () => {
  it('are as many for 20 projects as for 2, and read no KPI history', async () => {
    const few = await queriesOfOverview(2)
    await testDb().pool.query('DELETE FROM "public"."Session" WHERE "userId" = $1', [USER])
    await testDb().pool.query('DELETE FROM "public"."Project" WHERE "ownerUserId" = $1', [USER])

    const many = await queriesOfOverview(20)

    expect(many.map((query) => query.text)).toHaveLength(few.length)
    expect(many.filter((query) => query.text.includes('"RoutineKpi'))).toEqual([])
  }, 60_000)
})
