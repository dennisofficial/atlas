import {
  EMPTY_STEP_RAW_RETRIES,
  retriableEmptyStep,
  type RunId,
  type ThreadId,
} from '@dltech/atlas-core'

import type { TurnSpendTally } from '../ledger/record-turn-spend'
import type { SteppedTurn } from './model-step'
import { HandoffAborted } from './retry-ledger'
import type { TrackedTurnDeps } from './tracked-turn-deps'
import { ETurnStatus, type TurnOutcome } from './turn-outcome'
import type { TurnPosition } from './turn-position-state'
import { interruptedOutcomeOf, recordHandoffAborted } from './turn-step-helpers'
import { waitingIfBlocked } from './waiting-outcome'

export async function takeTurnStep(args: {
  deps: TrackedTurnDeps
  threadId: ThreadId
  runId: RunId
  position: TurnPosition
  spend: TurnSpendTally
  signal: AbortSignal
  stepOnce: () => Promise<SteppedTurn>
}): Promise<SteppedTurn | TurnOutcome> {
  const { deps, threadId, runId, position, signal } = args
  const attempt = async (): Promise<SteppedTurn | TurnOutcome> => {
    const stepped = await args.stepOnce().catch((error: unknown) => {
      if (!signal.aborted || error instanceof HandoffAborted) throw error
      return undefined
    })
    if (stepped === undefined || (!stepped.ok && signal.aborted))
      return interruptedOutcomeOf({ deps, threadId, runId })
    if (stepped.ok && stepped.handoffAborted === true) {
      await recordHandoffAborted({ deps, threadId, runId, result: stepped.result })
      return { status: ETurnStatus.HandoffPaused, runId }
    }
    return (await waitingIfBlocked({ deps, stepped, threadId, runId })) ?? stepped
  }

  const first = await attempt()
  if ('status' in first) return first
  position.modelSteps += 1
  if (
    !first.ok ||
    position.silentRetries >= EMPTY_STEP_RAW_RETRIES ||
    !retriableEmptyStep(first.result)
  )
    return first

  position.silentRetries += 1
  args.spend.countStep(first.result.usage, first.result.billedUsd)
  return attempt()
}
