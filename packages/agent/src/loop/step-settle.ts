import { settleablePendingOf, type RunId, type ThreadId } from '@dltech/atlas-core'

import type { AgentRecordPort } from '../record/agent-record.port'
import { endedByTool } from './ended-by-tool'
import type { PauseSignal } from './pause-signal'
import { settlePendingCall } from './turn-position'
import type { TurnPosition } from './turn-position-state'
import { ETurnStatus, type TurnOutcome } from './turn-outcome'
import type { TrackedTurnDeps } from './tracked-turn-deps'
import type { TurnPlacements } from './turn-placements'

type LoopState = Awaited<ReturnType<AgentRecordPort['loopState']>>
type Composed = Awaited<ReturnType<AgentRecordPort['composedEvents']>>

export type StepOpening =
  | { kind: 'outcome'; outcome: TurnOutcome }
  | { kind: 'restart' }
  | { kind: 'open'; before: LoopState; beforeDrain: Composed }

export async function settleBeforeStep(args: {
  deps: TrackedTurnDeps
  position: TurnPosition
  threadId: ThreadId
  runId: RunId
  signal: AbortSignal
  interrupted: () => Promise<TurnOutcome>
  pause: PauseSignal | undefined
  placements: TurnPlacements | undefined
}): Promise<StepOpening> {
  const { deps, position, threadId, runId, pause } = args
  const beforeDrain = await deps.record.composedEvents({ threadId })
  const before = await deps.record.loopState({ threadId })
  const pendingBeforeDrain = settleablePendingOf(before)[0]
  if (pendingBeforeDrain !== undefined) await args.placements?.readyForTools()
  const settled = await settlePendingCall({
    pending: pendingBeforeDrain,
    threadId,
    settlePending: deps.settlePending,
    settleAttempted: position.settleAttempted,
    signal: args.signal,
    ...(pause === undefined ? {} : { pause }),
  })
  const outcome = (outcome: TurnOutcome): StepOpening => ({ kind: 'outcome', outcome })
  if (settled.kind === 'handoffPaused') return outcome({ status: ETurnStatus.HandoffPaused, runId })
  if (settled.kind === 'paused')
    return outcome({
      status: ETurnStatus.Paused,
      runId,
      callId: settled.callId,
      reason: settled.reason,
    })
  if (settled.kind === 'stalled')
    return outcome({
      status: ETurnStatus.Failed,
      runId,
      message: settled.message,
      cause: settled.cause,
    })
  if (settled.kind === 'interrupted') {
    const events = await deps.record.composedEvents({ threadId })
    const state = await deps.record.loopState({ threadId })
    if (settleablePendingOf(state).length === 0 && endedByTool({ events, endsTurn: deps.endsTurn }))
      return outcome({ status: ETurnStatus.Completed, runId })
    return outcome(await args.interrupted())
  }
  if (settled.kind === 'parked')
    return outcome({ status: ETurnStatus.Parked, runId, callId: settled.callId })
  if (settled.kind === 'settled') {
    position.settleAttempted = pendingBeforeDrain?.callId
    return { kind: 'restart' }
  }
  return { kind: 'open', before, beforeDrain }
}
