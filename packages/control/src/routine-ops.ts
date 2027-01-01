import { randomUUID } from 'node:crypto'

import {
  EMessageOrigin,
  ESessionStatus,
  type PluginViewFold,
  type RecordEvent,
} from '@dltech/atlas-core'
import { INBOX_KIND_MESSAGE, isRoutineFinished } from '@dltech/atlas-protocol'
import type { z } from 'zod'

import { postIn } from './inbox-ops'
import type { LeaseOps } from './lease-ops'
import { factoryOffIn, runPromptIn } from './factory-run'
import type { ControlTx, RoutineRow, RoutineRunOutcome } from './port'
import { mainThreadLiveViewIn } from './session-liveness'
import { createSessionIn } from './session-ops'

export type RunRoutineParams = {
  routineId: string
  scheduledFor: string
  now: string
  wedgedAfterMs: number
  nextOccurrence: (args: { after: string }) => string
  createSessionId: () => { sessionId: string; mainThreadId: string }
}

export type RunRoutineResult = {
  outcome: RoutineRunOutcome
  sessionId?: string | undefined
  reason?: string | undefined
}

const finishedStates: ReadonlySet<ESessionStatus> = new Set([
  ESessionStatus.Idle,
  ESessionStatus.Failed,
  ESessionStatus.StartFailed,
  ESessionStatus.SetupFailed,
])

const isWedged = (params: {
  live: boolean
  since: string | undefined
  now: string
  wedgedAfterMs: number
}): boolean =>
  params.live === false &&
  params.since !== undefined &&
  Date.parse(params.now) - Date.parse(params.since) > params.wedgedAfterMs

const busyStateOf = async (params: {
  tx: ControlTx
  leases: LeaseOps
  routine: RoutineRow
  now: string
  wedgedAfterMs: number
  eventSchema?: z.ZodType<RecordEvent> | undefined
  pluginViews?: readonly PluginViewFold[] | undefined
}): Promise<ESessionStatus | undefined> => {
  const lastSessionId = params.routine.lastSessionId
  if (lastSessionId === null) return undefined
  const live = await mainThreadLiveViewIn({ ...params, sessionId: lastSessionId })
  if (live === undefined) return undefined
  const status = live.value.status
  if (finishedStates.has(status.state)) return undefined
  const wedged = isWedged({
    live: live.live,
    since: status.since,
    now: params.now,
    wedgedAfterMs: params.wedgedAfterMs,
  })
  return wedged ? undefined : status.state
}

const laterOccurrence = (params: { scheduledFor: string; now: string }): string =>
  Date.parse(params.now) > Date.parse(params.scheduledFor) ? params.now : params.scheduledFor

const startRoutineSessionIn = async (params: {
  tx: ControlTx
  routine: RoutineRow
  sessionId: string
  mainThreadId: string
  scheduledFor: string
  at: string
}): Promise<void> => {
  const { tx, routine, sessionId, at } = params
  await createSessionIn({
    tx,
    sessionId,
    mainThreadId: params.mainThreadId,
    userId: routine.userId,
    projectId: routine.projectId,
    title: routine.name,
    model: {
      ref: routine.modelRef ?? undefined,
      effort: routine.modelEffort ?? undefined,
      fast: routine.modelFast ?? undefined,
    },
    routineId: routine.routineId,
    publisher: routine.publisher,
    at,
  })
  await postIn({
    tx,
    sessionId,
    kind: INBOX_KIND_MESSAGE,
    payload: JSON.stringify({
      text: await runPromptIn({ tx, routine }),
      via: EMessageOrigin.Routine,
    }),
    at,
  })
  await tx.insertRoutineRun({
    id: randomUUID(),
    routineId: routine.routineId,
    scheduledFor: params.scheduledFor,
    outcome: 'started',
    sessionId,
    at,
  })
}

export const runRoutineNowIn = async (params: {
  tx: ControlTx
  routineId: string
  userId: string
  sessionId: string
  mainThreadId: string
  at: string
}): Promise<{ sessionId: string } | undefined> => {
  const { tx, sessionId, at } = params
  const routine = await tx.lockRoutine(params.routineId)
  if (routine === undefined || routine.userId !== params.userId) return undefined
  await startRoutineSessionIn({
    tx,
    routine,
    sessionId,
    mainThreadId: params.mainThreadId,
    scheduledFor: at,
    at,
  })
  await tx.advanceRoutine({
    routineId: routine.routineId,
    expectedNextRunAt: routine.nextRunAt,
    nextRunAt: routine.nextRunAt,
    lastRunAt: at,
    lastSessionId: sessionId,
    at,
  })
  await tx.announceRoutines({ userId: routine.userId, projectId: routine.projectId })
  return { sessionId }
}

export const runRoutineIn = async (
  params: RunRoutineParams & {
    tx: ControlTx
    leases: LeaseOps
    eventSchema?: z.ZodType<RecordEvent> | undefined
    pluginViews?: readonly PluginViewFold[] | undefined
  },
): Promise<RunRoutineResult> => {
  const { tx, routineId, scheduledFor, now } = params
  const routine = await tx.lockRoutine(routineId)
  if (routine === undefined) return { outcome: 'skipped', reason: 'routine-not-found' }

  const skip = async (reason: string, advance: boolean): Promise<RunRoutineResult> => {
    await tx.insertRoutineRun({
      id: randomUUID(),
      routineId,
      scheduledFor,
      outcome: advance ? 'skipped-busy' : 'skipped',
      reason,
      at: now,
    })
    if (advance) {
      await tx.advanceRoutine({
        routineId,
        expectedNextRunAt: routine.nextRunAt,
        nextRunAt: params.nextOccurrence({ after: scheduledFor }),
        at: now,
      })
      await tx.announceRoutines({ userId: routine.userId, projectId: routine.projectId })
    }
    return { outcome: advance ? 'skipped-busy' : 'skipped', reason }
  }

  const nextAfterNow = () =>
    params.nextOccurrence({ after: laterOccurrence({ scheduledFor, now }) })

  if (isRoutineFinished(routine)) return skip('already-ran', false)
  if (!routine.enabled) return skip('disabled', false)
  if (Date.parse(routine.nextRunAt) > Date.parse(scheduledFor)) return skip('already-ran', false)
  if (await factoryOffIn({ tx, routine })) {
    await tx.advanceRoutine({
      routineId,
      expectedNextRunAt: routine.nextRunAt,
      nextRunAt: nextAfterNow(),
      at: now,
    })
    return { outcome: 'skipped', reason: 'factory-off' }
  }

  const busy = routine.once
    ? undefined
    : await busyStateOf({
        tx,
        leases: params.leases,
        routine,
        now,
        wedgedAfterMs: params.wedgedAfterMs,
        eventSchema: params.eventSchema,
        pluginViews: params.pluginViews,
      })
  if (busy !== undefined) return skip(busy, true)

  const { sessionId, mainThreadId } = params.createSessionId()
  await startRoutineSessionIn({ tx, routine, sessionId, mainThreadId, scheduledFor, at: now })
  await tx.advanceRoutine({
    routineId,
    expectedNextRunAt: routine.nextRunAt,
    ...(routine.once
      ? { nextRunAt: routine.nextRunAt, enabled: false }
      : { nextRunAt: nextAfterNow() }),
    lastRunAt: now,
    lastSessionId: sessionId,
    at: now,
  })
  await tx.announceRoutines({ userId: routine.userId, projectId: routine.projectId })
  return { outcome: 'started', sessionId }
}
