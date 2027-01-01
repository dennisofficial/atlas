import { EPublisher } from '@dltech/atlas-core'

import type { RoutineRow } from '../src/routine-rows'
import type { RoutinePatch } from '../src/routine-crud'
import type { RoutinePlane } from '../src/routine-service'

export const rowOf = (patch: Partial<RoutineRow> = {}): RoutineRow => ({
  routineId: 'r1',
  userId: 'u1',
  projectId: 'p1',
  name: 'standup',
  prompt: 'post the standup',
  cron: '0 9 * * 1-5',
  timezone: 'Europe/London',
  once: false,
  publisher: EPublisher.Operator,
  jobKind: null,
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

export const fakePlane = (rows: readonly RoutineRow[] = []) => {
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
    listRoutineRunsWithStates: async () => [],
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

export const input = {
  projectId: 'p1',
  name: 'standup',
  prompt: 'post the standup',
  cron: '0 9 * * 1-5',
  timezone: 'Europe/London',
}
