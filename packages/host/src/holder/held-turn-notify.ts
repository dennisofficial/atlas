import {
  deriveStatus,
  isResumableOf,
  notifyDecisionOf,
  type TurnNotifyFacts,
  notifyMomentOf,
  type ESessionStatus,
  type TurnNotify,
} from '@dltech/atlas-core'
import { logFieldsOf } from '@dltech/atlas-observability'

import type { HeldSessionDeps } from './held-session-deps'
import type { TurnLog } from './held-turns'
import type { TurnEnding } from './turn-boundary'

export { turnNotifyFactsOfState, type TurnNotifyFacts } from '@dltech/atlas-core'

export const turnNotifyRowOf = (args: {
  facts: TurnNotifyFacts
  continues: boolean
}): TurnNotify => ({
  pending: [...new Set(args.facts.pending.map((work) => work.kind))],
  operatorTurn: args.facts.operatorTurn,
  continues: args.continues,
})

const statusOf = (args: { deps: HeldSessionDeps; record: TurnLog }): ESessionStatus => {
  const cache = args.record.eventCache()
  const state = cache.hostState()
  return deriveStatus({
    facts: state.facts,
    live: true,
    queuedSince: cache.queuedSince(),
    pending: state.pending,
    now: new Date(args.deps.timers.now()).toISOString(),
  }).state
}

const turnEndedAtOf = (args: { record: TurnLog; ending: TurnEnding | null }): string | undefined =>
  args.ending === null ? undefined : args.record.eventCache().hostState().turn.lastAt

export const notifyTurnOf = (args: {
  deps: HeldSessionDeps
  record: TurnLog
  ending: TurnEnding | null
  facts: TurnNotifyFacts
}): void => {
  const notify = args.deps.notify
  if (notify === undefined) return
  const moment = notifyMomentOf({
    ending: args.ending,
    status: statusOf({ deps: args.deps, record: args.record }),
    continues: isResumableOf(args.record.eventCache().hostState().loop.state),
  })
  if (moment === null) return
  const decision = notifyDecisionOf({
    moment,
    pending: args.ending === null ? [] : args.facts.pending,
    operatorTurn: args.facts.operatorTurn,
  })
  const endedAt = turnEndedAtOf({ record: args.record, ending: args.ending })
  void notify({
    sessionId: args.deps.sessionId,
    threadId: args.record.threadId,
    seq: args.record.eventCache().currentHead().seq,
    moment,
    decision,
    ...(endedAt === undefined ? {} : { endedAt }),
  }).catch((error: unknown) => {
    args.deps.log?.warn({
      source: 'holder.turn',
      message: `notifying about the turn on ${args.deps.sessionId} failed`,
      ...logFieldsOf({ error }),
    })
  })
}
