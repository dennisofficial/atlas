import type { ESessionStatus } from '@dltech/atlas-core'
import type { Routine } from '@dltech/atlas-protocol'

import { clockAt, relativeOf } from './routine-format'
import { isRoutineSessionLive } from './routine-state'

export const ROUTINE_DEFAULT_MODEL_LABEL = 'Account default'
export const ROUTINE_RECENT_RUN_LIMIT = 6

export type RoutineModelLine = { label: string; details: readonly string[] }

export type RoutineCurrentRun = { sessionId: string; startedLine: string }

export const routineModelLineOf = (args: {
  routine: Pick<Routine, 'model' | 'effort' | 'fast'>
  models: readonly { id: string; label: string }[]
}): RoutineModelLine => {
  const { routine, models } = args
  const label =
    routine.model === null
      ? ROUTINE_DEFAULT_MODEL_LABEL
      : (models.find((model) => model.id === routine.model)?.label ?? routine.model)
  const details = [
    ...(routine.effort === null ? [] : [`${routine.effort} effort`]),
    ...(routine.fast === true ? ['fast'] : []),
  ]
  return { label, details }
}

export const routineCurrentRunOf = (args: {
  routine: Pick<Routine, 'lastRunAt' | 'lastSessionId'>
  sessionState: ESessionStatus | undefined
  now: number
  timeZone: string
}): RoutineCurrentRun | null => {
  const { routine, sessionState, now, timeZone } = args
  if (routine.lastSessionId === null || !isRoutineSessionLive(sessionState)) return null
  if (routine.lastRunAt === null)
    return { sessionId: routine.lastSessionId, startedLine: 'running' }
  const startedLine = `started ${clockAt({ iso: routine.lastRunAt, timeZone })}, ${relativeOf({ from: now, to: routine.lastRunAt })}`
  return { sessionId: routine.lastSessionId, startedLine }
}
