import { describe, expect, it } from 'bun:test'
import { EJobKind } from '@dltech/atlas-core'
import { useTestDatabase } from '@dltech/atlas-db/testing'

import { ControlPlane } from '../src/control-plane'
import { PostgresControlStore } from '../src/postgres'
import { routineRunsOf } from '../src/routine-service'
import { captureQueries } from './capture-queries.fixture'

const testDb = useTestDatabase()

const USER = 'rrq-user'
const T0 = '2026-11-02T12:00:00.000Z'

const seedRuns = async (args: {
  plane: ControlPlane
  projectId: string
  count: number
}): Promise<string> => {
  const { plane, projectId, count } = args
  await testDb().pool.query(
    `INSERT INTO "public"."Project" ("id", "name", "ownerUserId", "repo", "createdAt", "updatedAt")
     VALUES ($1, $1, $2, 'acme/app', now(), now())`,
    [projectId, USER],
  )
  const view = await plane.factory.turnOn({
    userId: USER,
    projectId,
    timezone: 'UTC',
    jobs: [{ kind: EJobKind.TestHealth }],
  })
  const routineId = view.jobs[0]?.routine.routineId ?? ''
  for (let index = 0; index < count; index += 1) {
    await plane.runRoutineNow({
      routineId,
      userId: USER,
      sessionId: `${projectId}-run-${index}`,
      mainThreadId: `${projectId}-thread-${index}`,
    })
  }
  return routineId
}

describe('the queries of the run history of a routine', () => {
  it('are as many for 20 runs as for 2', async () => {
    await testDb().pool.query(
      `INSERT INTO "public"."User" ("id", "email", "name", "createdAt", "updatedAt")
       VALUES ($1, 'rrq@example.com', 'Runs', now(), now())`,
      [USER],
    )
    const plane = new ControlPlane({
      store: new PostgresControlStore(testDb().db),
      clock: () => T0,
    })
    const few = await seedRuns({ plane, projectId: 'rrq-few', count: 2 })
    const many = await seedRuns({ plane, projectId: 'rrq-many', count: 20 })

    const measure = async (routineId: string) => {
      const capture = captureQueries()
      const { runs } = await routineRunsOf({ plane, userId: USER, routineId, limit: 100 })
      const queries = capture.stop()
      await plane.viewCatchUpIdle()
      return { runs, queries: queries.map((query) => query.text) }
    }

    const small = await measure(few)
    const large = await measure(many)

    expect(large.runs.filter((run) => run.state !== null && run.state !== undefined)).toHaveLength(
      20,
    )
    expect(large.queries).toHaveLength(small.queries.length)
  }, 60_000)
})
