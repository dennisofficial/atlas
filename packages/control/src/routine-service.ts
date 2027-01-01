import { randomUUID } from 'node:crypto'

import { EPublisher, type JsonValue } from '@dltech/atlas-core'
import {
  isRoutineFinished,
  type Routine,
  type RoutineCreateInput,
  type RoutineListOutput,
  type RoutineRunOutput,
  type RoutineRunRow,
  type RoutineRunsOutput,
  type RoutineUpdateInput,
} from '@dltech/atlas-protocol'
import type { ControlPlane } from './control-plane'
import type { StatedRoutineRun } from './factory-run-states'
import type { EffectReceiptKey } from './port'
import type { RoutinePatch } from './routine-crud'
import { replayedMaybeRoutineOf, replayedRunNowOf } from './routine-receipts'
import type { RoutineRow } from './routine-rows'
import { checkedCron, nextRunOf } from './routine-schedule'

export { MINIMUM_ROUTINE_GAP_MINUTES, RoutineInvalidError } from './routine-schedule'

export class RoutineNotFoundError extends Error {
  constructor(routineId: string) {
    super(`routine not found: ${routineId}`)
    this.name = 'RoutineNotFoundError'
  }
}

export type RoutinePlane = Pick<
  ControlPlane,
  | 'createRoutine'
  | 'deleteRoutine'
  | 'listRoutineRunsWithStates'
  | 'listRoutines'
  | 'readRoutine'
  | 'readEffectReceipt'
  | 'runRoutineNow'
  | 'updateRoutine'
>

export type RoutinesFor = {
  plane: RoutinePlane
  userId: string
  projectId?: string | undefined
}

export const routineOf = (row: RoutineRow): Routine => ({
  routineId: row.routineId,
  projectId: row.projectId,
  name: row.name,
  prompt: row.prompt,
  cron: row.cron,
  timezone: row.timezone,
  once: row.once,
  publisher: row.publisher,
  enabled: row.enabled,
  model: row.modelRef,
  effort: row.modelEffort,
  fast: row.modelFast,
  nextRunAt: row.nextRunAt,
  lastRunAt: row.lastRunAt,
  lastSessionId: row.lastSessionId,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
  jobKind: row.jobKind,
})

const runOf = (row: StatedRoutineRun): RoutineRunRow => ({
  runId: row.id,
  scheduledFor: row.scheduledFor,
  outcome: row.outcome,
  reason: row.reason,
  sessionId: row.sessionId,
  at: row.at,
  state: row.state,
})

const routineIn = async (args: RoutinesFor & { routineId: string }): Promise<RoutineRow> => {
  const row = await args.plane.readRoutine({ routineId: args.routineId, userId: args.userId })
  if (row === undefined) throw new RoutineNotFoundError(args.routineId)
  if (args.projectId !== undefined && row.projectId !== args.projectId) {
    throw new RoutineNotFoundError(args.routineId)
  }
  return row
}

const replayedOf = async <T>(args: {
  plane: RoutinePlane
  receipt: EffectReceiptKey | undefined
  decode: (result: JsonValue) => T
}): Promise<T | undefined> => {
  if (args.receipt === undefined) return undefined
  const result = await args.plane.readEffectReceipt(args.receipt)
  return result === undefined ? undefined : args.decode(result)
}

export const routineListOf = async (scope: RoutinesFor): Promise<RoutineListOutput> => {
  const rows = await scope.plane.listRoutines({ userId: scope.userId, projectId: scope.projectId })
  return { routines: rows.map(routineOf) }
}

export const routineGetOf = async (args: RoutinesFor & { routineId: string }): Promise<Routine> =>
  routineOf(await routineIn(args))

export const routineCreateOf = async (
  args: { userId: string; input: RoutineCreateInput; receipt?: EffectReceiptKey | undefined } & {
    plane: RoutinePlane
  },
): Promise<Routine> => {
  const once = args.input.once ?? false
  const cron = checkedCron({ cron: args.input.cron, timezone: args.input.timezone, once })
  const now = new Date()
  const at = now.toISOString()
  const row: RoutineRow = {
    routineId: randomUUID(),
    userId: args.userId,
    projectId: args.input.projectId,
    name: args.input.name,
    prompt: args.input.prompt,
    cron: args.input.cron,
    timezone: args.input.timezone,
    once,
    publisher: args.input.publisher ?? EPublisher.Operator,
    jobKind: null,
    enabled: args.input.enabled ?? true,
    modelRef: args.input.model ?? null,
    modelEffort: args.input.effort ?? null,
    modelFast: args.input.fast ?? null,
    nextRunAt: nextRunOf({ cron, timezone: args.input.timezone, after: now }),
    lastRunAt: null,
    lastSessionId: null,
    createdAt: at,
    updatedAt: at,
  }
  const created = await args.plane.createRoutine(row, args.receipt)
  return routineOf(created)
}

export const routineUpdateOf = async (
  args: RoutinesFor & { input: RoutineUpdateInput; receipt?: EffectReceiptKey | undefined },
): Promise<Routine> => {
  const replayed = await replayedOf({
    plane: args.plane,
    receipt: args.receipt,
    decode: replayedMaybeRoutineOf,
  })
  if (replayed !== undefined) return routineOf(replayed)
  const row = await routineIn({ ...args, routineId: args.input.routineId })
  const cron = args.input.cron ?? row.cron
  const timezone = args.input.timezone ?? row.timezone
  const once = args.input.once ?? row.once
  const rescheduled = cron !== row.cron || timezone !== row.timezone || once !== row.once
  const enabled = args.input.enabled ?? (rescheduled && isRoutineFinished(row) ? true : undefined)
  const enabling = enabled === true && !row.enabled
  const parsed = checkedCron({ cron, timezone, once })
  const at = new Date().toISOString()
  const patch: RoutinePatch = {
    ...(args.input.name === undefined ? {} : { name: args.input.name }),
    ...(args.input.prompt === undefined ? {} : { prompt: args.input.prompt }),
    ...(args.input.cron === undefined ? {} : { cron: args.input.cron }),
    ...(args.input.timezone === undefined ? {} : { timezone: args.input.timezone }),
    ...(args.input.once === undefined ? {} : { once: args.input.once }),
    ...(args.input.publisher === undefined ? {} : { publisher: args.input.publisher }),
    ...(enabled === undefined ? {} : { enabled }),
    ...(args.input.model === undefined ? {} : { modelRef: args.input.model }),
    ...(args.input.effort === undefined ? {} : { modelEffort: args.input.effort }),
    ...(args.input.fast === undefined ? {} : { modelFast: args.input.fast }),
  }
  const changed = await args.plane.updateRoutine({
    routineId: row.routineId,
    userId: args.userId,
    receipt: args.receipt,
    patch,
    ...(rescheduled || enabling
      ? { nextRunAt: nextRunOf({ cron: parsed, timezone, after: new Date(at) }) }
      : {}),
    at,
  })
  if (changed === undefined) throw new RoutineNotFoundError(row.routineId)
  return routineOf(changed)
}

export const routineRemoveOf = async (args: {
  plane: RoutinePlane
  userId: string
  routineId: string
  projectId?: string | undefined
  receipt?: EffectReceiptKey | undefined
}): Promise<{ removed: boolean }> => {
  const removed = await args.plane.deleteRoutine({
    routineId: args.routineId,
    userId: args.userId,
    projectId: args.projectId,
    receipt: args.receipt,
  })
  return { removed }
}

export const routineRunsOf = async (
  args: RoutinesFor & { routineId: string; limit?: number | undefined },
): Promise<RoutineRunsOutput> => {
  await routineIn({ ...args, routineId: args.routineId })
  const rows = await args.plane.listRoutineRunsWithStates({
    routineId: args.routineId,
    limit: args.limit ?? 20,
  })
  return { runs: rows.map(runOf) }
}

export const routineRunNowOf = async (
  args: RoutinesFor & { routineId: string; receipt?: EffectReceiptKey | undefined },
): Promise<RoutineRunOutput> => {
  const replayed = await replayedOf({
    plane: args.plane,
    receipt: args.receipt,
    decode: replayedRunNowOf,
  })
  if (replayed !== undefined) return { sessionId: replayed.sessionId }
  const row = await routineIn({ ...args, routineId: args.routineId })
  const started = await args.plane.runRoutineNow({
    receipt: args.receipt,
    routineId: row.routineId,
    userId: args.userId,
    sessionId: randomUUID(),
    mainThreadId: randomUUID(),
  })
  if (started === undefined) throw new RoutineNotFoundError(row.routineId)
  return { sessionId: started.sessionId }
}
