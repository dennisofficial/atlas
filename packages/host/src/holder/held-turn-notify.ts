import {
  deriveStatus,
  type ENotifyMoment,
  lastTurnEndedOfState,
  notifyDecisionOf,
  owedTeammateFailureOf,
  type TurnNotifyFacts,
  notifyMomentOf,
  type ESessionStatus,
  type TurnNotify,
} from '@dltech/atlas-core'
import { logFieldsOf } from '@dltech/atlas-observability'

import type { HeldSessionDeps } from './held-session-deps'
import type { TurnLog } from './held-turns'
import { relayTeammateFailureOf } from './teammate-failure-relay'
import type { TurnEnding } from './turn-boundary'

export { turnNotifyFactsOfState, type TurnNotifyFacts } from '@dltech/atlas-core'

export const turnNotifyRowOf = (facts: TurnNotifyFacts): TurnNotify => ({
  pending: [...new Set(facts.pending.map((work) => work.kind))],
  operatorTurn: facts.operatorTurn,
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

export const turnMomentOf = (args: {
  deps: HeldSessionDeps
  record: TurnLog
  ending: TurnEnding | null
}): ENotifyMoment | null =>
  notifyMomentOf({
    ending: args.ending,
    status: statusOf({ deps: args.deps, record: args.record }),
  })

export const notifyTurnOf = (args: {
  deps: HeldSessionDeps
  record: TurnLog
  ending: TurnEnding | null
  facts: TurnNotifyFacts
}): void => {
  const notify = args.deps.notify
  if (notify === undefined) return
  const moment = turnMomentOf(args)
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

export const announceTurnEndOf = (args: {
  deps: HeldSessionDeps
  record: TurnLog
  ending: TurnEnding
  turnId: string
  facts: TurnNotifyFacts
}): void => {
  notifyTurnOf(args)
  relayTeammateFailureOf({
    ...args,
    operatorTurn: args.facts.operatorTurn,
    momentOf: () => turnMomentOf(args),
  })
}

export const replayOwedTeammateFailureOf = (args: {
  deps: HeldSessionDeps
  record: TurnLog
}): void => {
  const owed = owedTeammateFailureOf(lastTurnEndedOfState(args.record.eventCache().hostState()))
  if (owed === null) return
  relayTeammateFailureOf({
    deps: args.deps,
    record: args.record,
    ending: owed.ending,
    turnId: owed.turnId,
    operatorTurn: false,
    momentOf: () => turnMomentOf({ ...args, ending: owed.ending }),
  })
}
