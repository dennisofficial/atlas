import { toEventId, toRunId, type ThreadId } from '../events/ids'
import type { RecordEvent } from '../record/event'
import { hashSchema } from '../record/event'
import { type HostState, stepHostState } from '../record/checkpoint/host-state'
import { type ETurnEndedBy, ETurnOutcome } from '../record/turns'
import { deriveStatus } from '../record/views/derive-status'
import { ENotifyMoment, notifyMomentOf } from './moment'

const PREVIEW_HASH = hashSchema.parse('0'.repeat(64))

const turnEndedPreviewOf = (args: {
  state: HostState
  threadId: ThreadId
  turnId: string
  ending: { outcome: ETurnOutcome; by: ETurnEndedBy }
  seq: number
  now: string
}): RecordEvent => ({
  type: 'turn-ended',
  turnId: args.turnId,
  outcome: args.ending.outcome,
  by: args.ending.by,
  id: toEventId(`preview-${args.turnId}`),
  seq: args.seq,
  threadId: args.threadId,
  runId: toRunId(`preview-${args.turnId}`),
  depth: 0,
  at: args.now,
  epoch: 0,
  prevHash: PREVIEW_HASH,
})

export const turnEndMomentOf = (args: {
  state: HostState
  threadId: ThreadId
  turnId: string
  ending: { outcome: ETurnOutcome; by: ETurnEndedBy }
  seq: number
  queuedSince: string | null
  now: string
}): ENotifyMoment | null => {
  const ended = stepHostState(args.state, turnEndedPreviewOf(args))
  const status = deriveStatus({
    facts: ended.facts,
    live: true,
    queuedSince: args.queuedSince,
    pending: ended.pending,
    now: args.now,
  }).state
  return notifyMomentOf({ ending: args.ending, status })
}

export const teammateRelayOwedAtEnd = (args: {
  state: HostState
  threadId: ThreadId
  turnId: string
  ending: { outcome: ETurnOutcome; by: ETurnEndedBy }
  operatorTurn: boolean
  seq: number
  queuedSince: string | null
  now: string
}): boolean => {
  if (args.operatorTurn) return false
  if (!RELAYABLE_OUTCOMES.includes(args.ending.outcome)) return false
  return turnEndMomentOf(args) === ENotifyMoment.TurnFailed
}

const RELAYABLE_OUTCOMES: readonly ETurnOutcome[] = [ETurnOutcome.Failed, ETurnOutcome.Interrupted]
