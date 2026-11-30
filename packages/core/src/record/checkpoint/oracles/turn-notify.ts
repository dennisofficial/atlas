import type { Event } from '../../../events/envelope'
import { operatorTurnOf } from '../../../notify/operator-turn'
import { pendingWorkOf, type PendingWork } from '../../../notify/pending-work'
import type { RecordEvent } from '../../event'
import { toLoopEvent } from '../../loop-events'

export type TurnNotifyFacts = {
  pending: readonly PendingWork[]
  operatorTurn: boolean
}

const loopEventsOf = (events: readonly RecordEvent[]): Event[] =>
  events.flatMap((event) => {
    const loop = toLoopEvent({ event })
    return loop === undefined ? [] : [loop]
  })

export const turnNotifyFactsOf = (args: { events: readonly RecordEvent[] }): TurnNotifyFacts => ({
  pending: pendingWorkOf({ events: loopEventsOf(args.events) }),
  operatorTurn: operatorTurnOf({ events: args.events }),
})
