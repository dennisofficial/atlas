import { clockAt, dateAt, relativeOf } from './routine-format'
import { scheduleSummaryOf } from './routine-schedule'
import { ERoutineState } from './routine-state'

export const routineScheduleLineOf = (args: {
  routine: { cron: string; once: boolean; nextRunAt: string }
  timeZone: string
}): string => {
  const { routine, timeZone } = args
  if (!routine.once) return scheduleSummaryOf(routine.cron)
  return `Once, ${dateAt({ iso: routine.nextRunAt, timeZone })}`
}

export const metaLineOf = (args: {
  routine: { cron: string; once: boolean; lastRunAt: string | null; nextRunAt: string }
  state: ERoutineState
  now: number
  timeZone: string
}): string => {
  const { routine, state, now, timeZone } = args
  const schedule = routineScheduleLineOf({ routine, timeZone })
  if (state === ERoutineState.Working && routine.lastRunAt !== null) {
    return `Running since ${clockAt({ iso: routine.lastRunAt, timeZone })}`
  }
  if (state === ERoutineState.Off) return `${schedule}, paused`
  if (state === ERoutineState.Done) return schedule
  if (state === ERoutineState.Skipped) {
    return `${schedule}, ${routine.once ? 'did not start' : 'last run skipped'}`
  }
  const relative = relativeOf({ from: now, to: routine.nextRunAt })
  return routine.once ? `${schedule}, ${relative}` : `${schedule}, next ${relative}`
}
