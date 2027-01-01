import { afterEach, beforeEach, describe, expect, it, setSystemTime } from 'bun:test'

import { EPublisher } from '@dltech/atlas-core'

import type { RoutineRow } from '../src/routine-rows'
import type { RoutinePatch } from '../src/routine-crud'
import {
  RoutineInvalidError,
  RoutineNotFoundError,
  routineCreateOf,
  routineGetOf,
  routineListOf,
  routineRemoveOf,
  routineRunNowOf,
  routineUpdateOf,
  type RoutinePlane,
} from '../src/routine-service'

const rowOf = (patch: Partial<RoutineRow> = {}): RoutineRow => ({
  routineId: 'r1',
  userId: 'u1',
  projectId: 'p1',
  name: 'standup',
  prompt: 'post the standup',
  cron: '0 9 * * 1-5',
  timezone: 'Europe/London',
  once: false,
  publisher: EPublisher.Operator,
  enabled: true,
  modelRef: null,
  modelEffort: null,
  modelFast: null,
  nextRunAt: '2026-11-20T09:00:00.000Z',
  lastRunAt: null,
  lastSessionId: null,
  createdAt: '2026-11-19T10:00:00.000Z',
  updatedAt: '2026-11-19T10:00:00.000Z',
  ...patch,
})

const fakePlane = (rows: readonly RoutineRow[] = []) => {
  const routines = new Map(rows.map((row) => [row.routineId, row]))
  const sessions: { userId: string; projectId: string | null; routineId: string | undefined }[] = []
  const plane: RoutinePlane = {
    createRoutine: async (row) => {
      routines.set(row.routineId, row)
      return row
    },
    runRoutineNow: async (args) => {
      const row = routines.get(args.routineId)
      if (row === undefined || row.userId !== args.userId) return undefined
      sessions.push({ userId: args.userId, projectId: row.projectId, routineId: row.routineId })
      return { sessionId: args.sessionId }
    },
    deleteRoutine: async ({ routineId, userId, projectId }) => {
      const row = routines.get(routineId)
      if (row === undefined || row.userId !== userId) return false
      if (projectId !== undefined && row.projectId !== projectId) return false
      routines.delete(routineId)
      return true
    },
    listRoutineRuns: async () => [],
    readEffectReceipt: async () => undefined,
    listRoutines: async ({ userId, projectId }) =>
      [...routines.values()].filter(
        (row) => row.userId === userId && (projectId === undefined || row.projectId === projectId),
      ),
    readRoutine: async ({ routineId, userId }) => {
      const row = routines.get(routineId)
      return row === undefined || row.userId !== userId ? undefined : row
    },
    updateRoutine: async (args) => {
      const row = routines.get(args.routineId)
      if (row === undefined || row.userId !== args.userId) return undefined
      const patch: RoutinePatch = args.patch
      const next: RoutineRow = {
        ...row,
        ...(patch.name === undefined ? {} : { name: patch.name }),
        ...(patch.prompt === undefined ? {} : { prompt: patch.prompt }),
        ...(patch.cron === undefined ? {} : { cron: patch.cron }),
        ...(patch.timezone === undefined ? {} : { timezone: patch.timezone }),
        ...(patch.once === undefined ? {} : { once: patch.once }),
        ...(patch.publisher === undefined ? {} : { publisher: patch.publisher }),
        ...(patch.enabled === undefined ? {} : { enabled: patch.enabled }),
        ...(patch.modelRef === undefined ? {} : { modelRef: patch.modelRef }),
        ...(patch.modelEffort === undefined ? {} : { modelEffort: patch.modelEffort }),
        ...(patch.modelFast === undefined ? {} : { modelFast: patch.modelFast }),
        nextRunAt: args.nextRunAt ?? row.nextRunAt,
        updatedAt: args.at,
      }
      routines.set(next.routineId, next)
      return next
    },
  }
  return { plane, routines, sessions }
}

const input = {
  projectId: 'p1',
  name: 'standup',
  prompt: 'post the standup',
  cron: '0 9 * * 1-5',
  timezone: 'Europe/London',
}

describe('routineCreateOf', () => {
  beforeEach(() => setSystemTime(new Date('2026-11-19T10:00:00.000Z')))
  afterEach(() => setSystemTime())

  it('builds the row with its next run in the routine timezone', async () => {
    const { plane, routines } = fakePlane()
    const routine = await routineCreateOf({ plane, userId: 'u1', input })
    expect(routine.name).toBe('standup')
    expect(routine.enabled).toBe(true)
    expect(routines.get(routine.routineId)?.nextRunAt).toBe('2026-11-20T09:00:00.000Z')
  })

  it('rejects a cron that runs more often than every five minutes', async () => {
    const { plane } = fakePlane()
    const failed = routineCreateOf({
      plane,
      userId: 'u1',
      input: { ...input, cron: '*/2 * * * *' },
    })
    await expect(failed).rejects.toBeInstanceOf(RoutineInvalidError)
    await expect(failed).rejects.toThrow('a routine runs at most every 5 minutes')
  })

  it('rejects an unknown timezone', async () => {
    const { plane } = fakePlane()
    await expect(
      routineCreateOf({ plane, userId: 'u1', input: { ...input, timezone: 'Mars/Olympus' } }),
    ).rejects.toThrow('unknown timezone: Mars/Olympus')
  })

  it('rejects a cron it cannot parse', async () => {
    const { plane } = fakePlane()
    await expect(
      routineCreateOf({ plane, userId: 'u1', input: { ...input, cron: 'every morning' } }),
    ).rejects.toBeInstanceOf(RoutineInvalidError)
  })

  it('publishes as the operator unless the routine asks for the Atlas bot', async () => {
    const { plane, routines } = fakePlane()
    const plain = await routineCreateOf({ plane, userId: 'u1', input })
    const bot = await routineCreateOf({
      plane,
      userId: 'u1',
      input: { ...input, publisher: EPublisher.AtlasBot },
    })
    expect(plain.publisher).toBe(EPublisher.Operator)
    expect(bot.publisher).toBe(EPublisher.AtlasBot)
    expect(routines.get(bot.routineId)?.publisher).toBe(EPublisher.AtlasBot)
  })

  it('changes the publisher only when an update names one', async () => {
    const { plane } = fakePlane([rowOf({ publisher: EPublisher.AtlasBot })])
    const renamed = await routineUpdateOf({
      plane,
      userId: 'u1',
      input: { routineId: 'r1', name: 'renamed' },
    })
    expect(renamed.publisher).toBe(EPublisher.AtlasBot)
    const switched = await routineUpdateOf({
      plane,
      userId: 'u1',
      input: { routineId: 'r1', publisher: EPublisher.Operator },
    })
    expect(switched.publisher).toBe(EPublisher.Operator)
  })
})

describe('a one-time routine', () => {
  beforeEach(() => setSystemTime(new Date('2026-11-21T10:00:00.000Z')))
  afterEach(() => setSystemTime())

  const ran = rowOf({
    cron: '0 9 20 11 *',
    once: true,
    enabled: false,
    lastRunAt: '2026-11-20T09:00:50.000Z',
    lastSessionId: 's1',
  })

  it('is created for the next match, and the frequency floor does not apply', async () => {
    const { plane } = fakePlane()
    const routine = await routineCreateOf({
      plane,
      userId: 'u1',
      input: { ...input, cron: '* * * * *', once: true },
    })
    expect(routine).toMatchObject({ once: true, enabled: true })
    expect(routine.nextRunAt).toBe('2026-11-21T10:01:00.000Z')
  })

  it('cannot become repeating below the frequency floor', async () => {
    const { plane } = fakePlane([rowOf({ cron: '* * * * *', once: true })])
    await expect(
      routineUpdateOf({ plane, userId: 'u1', input: { routineId: 'r1', once: false } }),
    ).rejects.toThrow('a routine runs at most every 5 minutes')
  })

  it('stays finished when an edit saves the same schedule', async () => {
    const { plane } = fakePlane([ran])
    const routine = await routineUpdateOf({
      plane,
      userId: 'u1',
      input: {
        routineId: 'r1',
        name: 'renamed',
        cron: ran.cron,
        timezone: ran.timezone,
        once: true,
      },
    })
    expect(routine).toMatchObject({
      name: 'renamed',
      enabled: false,
      nextRunAt: '2026-11-20T09:00:00.000Z',
    })
  })

  it('is armed again by a new schedule', async () => {
    const { plane } = fakePlane([ran])
    const routine = await routineUpdateOf({
      plane,
      userId: 'u1',
      input: { routineId: 'r1', cron: '0 9 24 11 *' },
    })
    expect(routine).toMatchObject({ enabled: true, nextRunAt: '2026-11-24T09:00:00.000Z' })
  })

  it('stays paused under a new schedule when it was paused before its run', async () => {
    const { plane } = fakePlane([rowOf({ once: true, enabled: false })])
    const routine = await routineUpdateOf({
      plane,
      userId: 'u1',
      input: { routineId: 'r1', cron: '0 9 24 11 *' },
    })
    expect(routine).toMatchObject({ enabled: false, nextRunAt: '2026-11-24T09:00:00.000Z' })
  })
})

describe('routine scoping', () => {
  afterEach(() => setSystemTime())

  it('lists only the routines of the project asked for', async () => {
    const { plane } = fakePlane([rowOf(), rowOf({ routineId: 'r2', projectId: 'p2' })])
    const listed = await routineListOf({ plane, userId: 'u1', projectId: 'p1' })
    expect(listed.routines.map((routine) => routine.routineId)).toEqual(['r1'])
  })

  it('reads one routine of the project, prompt and all', async () => {
    const { plane } = fakePlane([rowOf(), rowOf({ routineId: 'r2', projectId: 'p2' })])
    const routine = await routineGetOf({ plane, userId: 'u1', projectId: 'p1', routineId: 'r1' })
    expect(routine.prompt).toBe('post the standup')
    expect(routine.nextRunAt).toBe('2026-11-20T09:00:00.000Z')
  })

  it('refuses to read a routine of another project', async () => {
    const { plane } = fakePlane()
    await expect(
      routineGetOf({ plane, userId: 'u1', projectId: 'p2', routineId: 'r1' }),
    ).rejects.toBeInstanceOf(RoutineNotFoundError)
  })

  it('refuses to read a routine that is gone', async () => {
    const { plane } = fakePlane()
    await expect(routineGetOf({ plane, userId: 'u1', routineId: 'gone' })).rejects.toThrow(
      'routine not found: gone',
    )
  })

  it('refuses to update a routine of another project', async () => {
    const { plane } = fakePlane()
    await expect(
      routineUpdateOf({
        plane,
        userId: 'u1',
        projectId: 'p2',
        input: { routineId: 'r1', name: 'other' },
      }),
    ).rejects.toBeInstanceOf(RoutineNotFoundError)
  })

  it('refuses to update a routine that is gone', async () => {
    const { plane } = fakePlane()
    await expect(
      routineUpdateOf({ plane, userId: 'u1', input: { routineId: 'gone', name: 'other' } }),
    ).rejects.toThrow('routine not found: gone')
  })

  it('recomputes the next run when a routine is re-enabled', async () => {
    setSystemTime(new Date('2026-11-21T10:00:00.000Z'))
    const { plane } = fakePlane([rowOf({ enabled: false })])
    const routine = await routineUpdateOf({
      plane,
      userId: 'u1',
      input: { routineId: 'r1', enabled: true },
    })
    expect(routine.enabled).toBe(true)
    expect(routine.nextRunAt).toBe('2026-11-23T09:00:00.000Z')
  })

  it('removes nothing when the routine belongs to another project', async () => {
    const { plane, routines } = fakePlane([rowOf()])
    const removed = await routineRemoveOf({
      plane,
      userId: 'u1',
      projectId: 'p2',
      routineId: 'r1',
    })
    expect(removed).toEqual({ removed: false })
    expect(routines.size).toBe(1)
  })

  it('runs a routine of this project in a session of that project', async () => {
    const { plane, sessions } = fakePlane([rowOf()])
    const run = await routineRunNowOf({ plane, userId: 'u1', projectId: 'p1', routineId: 'r1' })
    expect(run.sessionId.length).toBeGreaterThan(0)
    expect(sessions).toEqual([{ userId: 'u1', projectId: 'p1', routineId: 'r1' }])
  })

  it('refuses to run a routine of another project', async () => {
    const { plane } = fakePlane()
    await expect(
      routineRunNowOf({ plane, userId: 'u1', projectId: 'p2', routineId: 'r1' }),
    ).rejects.toBeInstanceOf(RoutineNotFoundError)
  })
})
