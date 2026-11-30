import { visibleLoopEvents } from '../../loop-events'
import type { RecordEvent } from '../../event'
import { isSurviving, visibleEvents, EMPTY_VISIBILITY, stepVisibility } from '../../visibility'
import { toLoopEvent } from '../../loop-events'
import type { Event } from '../../../events/envelope'
import { isHolderStateType } from '../types'

export const visibleOf = (log: readonly RecordEvent[]): RecordEvent[] => visibleEvents(log)

export const cachedOf = (log: readonly RecordEvent[]): RecordEvent[] => {
  const visible = new Set(visibleEvents(log))
  return log.filter((event) => visible.has(event) || isHolderStateType(event.type))
}

export const survivingLoopOf = (log: readonly RecordEvent[]): Event[] => {
  const state = log.reduce(stepVisibility, EMPTY_VISIBILITY)
  return log
    .filter((event) => isSurviving(state, event))
    .flatMap((event) => {
      const loop = toLoopEvent({ event })
      return loop === undefined ? [] : [loop]
    })
}

export const visibleLoopOf = visibleLoopEvents
