import {
  awaitsReplyOf,
  callIdsIn,
  dedupeCallIds,
  EModelPurpose,
  openParkedCallOfState,
  projectDirectoryOfState,
  settleablePendingOf,
  reliefSince,
  requestSizeOf,
  type ThreadId,
  type RunId,
} from '@dltech/atlas-core'

import { endedByTool } from './ended-by-tool'
import { guardRepeatLoop } from './loop-guard'
import { openTrackedTurn } from './open-turn'
import type { PauseSignal } from './pause-signal'
import { appendPending } from './pending-intake'
import { takeModelStepWithRetry } from './retrying-step'
import { stepRetryDeps } from './step-retry-deps'
import { settleBeforeStep } from './step-settle'
import { stepStreamerFor } from './streamed-chunks'
import type { TurnSpendTally } from '../ledger/record-turn-spend'
import { interruptedOutcomeOf, recordAbandonedStep, watchTurnStep } from './turn-step-helpers'
import { draftsFor, OPERATOR_STOP_REASON } from './step-drafts'
import { prepareStepAssembly, stepPrepareDepsOf } from './step-prepare'
import { openStep } from './step-open'
import { idleOrSwallowed } from './swallowed-outcome'
import { takeTurnStep } from './take-turn-step'
import { messageArrivedAfter } from './turn-position'
import { swallowedSince, tailForLoopGuard } from './turn-reads'
import { ETurnStatus, type TurnOutcome } from './turn-outcome'
import { closeQuietStep } from './close-quiet-step'
import { openPosition } from './turn-position-state'
import type { TrackedTurnDeps } from './tracked-turn-deps'
import type { TurnPlacements } from './turn-placements'

export type { TrackedTurnDeps } from './tracked-turn-deps'

export async function runTrackedTurn(
  deps: TrackedTurnDeps,
  {
    threadId,
    signal,
    pause,
    runId,
    spend,
    placements,
  }: {
    threadId: ThreadId
    signal?: AbortSignal
    pause?: PauseSignal
    runId: RunId
    spend: TurnSpendTally
    placements?: TurnPlacements | undefined
  },
): Promise<TurnOutcome> {
  const { record, ids } = deps
  const abortSignal = signal ?? new AbortController().signal
  const position = openPosition()
  const preparedAssembly = stepPrepareDepsOf({ deps, placements })

  const turn = { deps, threadId, runId }
  const interrupted = () => interruptedOutcomeOf(turn)
  const { turnStartSeq, projectDirectory } = await openTrackedTurn(turn)

  for (;;) {
    if (pause?.paused === true) return { status: ETurnStatus.HandoffPaused, runId }

    const settling = await settleBeforeStep({
      deps,
      position,
      threadId,
      runId,
      signal: abortSignal,
      interrupted,
      pause,
      placements,
    })
    if (settling.kind === 'outcome') return settling.outcome
    if (settling.kind === 'restart') continue
    const { before, beforeDrain } = settling

    const intake = await appendPending({
      intake: deps.intake,
      record,
      ids,
      threadId,
      signal: abortSignal,
    })
    if (!intake.ok) {
      if (abortSignal.aborted) return interrupted()
      throw intake.cause
    }
    const changed = intake.drained || intake.wakesTurn
    const events = changed ? await record.composedEvents({ threadId }) : beforeDrain
    const state = changed ? await record.loopState({ threadId }) : before
    if (
      settleablePendingOf(state).length === 0 &&
      endedByTool({ events, endsTurn: deps.endsTurn })
    ) {
      return { status: ETurnStatus.Completed, runId }
    }
    const directory = projectDirectoryOfState({
      state,
      launchDirectory: deps.launchDirectory,
    })

    const parkedCallId = openParkedCallOfState(state)
    if (parkedCallId !== undefined)
      return { status: ETurnStatus.Parked, runId, callId: parkedCallId }

    if (reliefSince({ events, seq: position.seenThrough ?? turnStartSeq })) {
      position.resetAssembly()
      position.seenThrough = state.lastSeq
      continue
    }

    const guarded = await guardRepeatLoop({
      events: await tailForLoopGuard({ deps, threadId, state }),
      threadId,
      tools: deps.tools,
      projectDirectory,
      applyLoopCut: deps.applyLoopCut,
      onLoopCut: deps.onLoopCut,
      loopCuts: position.loopCuts,
    })
    if (guarded.kind === 'failed') {
      return { status: ETurnStatus.Failed, runId, message: guarded.message, cause: guarded.cause }
    }
    if (guarded.kind === 'cut') {
      position.loopCuts += 1
      position.resetAssembly()
      continue
    }

    if (
      !awaitsReplyOf(state) &&
      !(await messageArrivedAfter({ record, threadId, seenThrough: position.seenThrough }))
    ) {
      return idleOrSwallowed({
        swallowed: await swallowedSince({
          record,
          threadId,
          turnStartSeq,
          committed: position.committedCalls,
        }),
        runId,
      })
    }

    const watched = await watchTurnStep({ ...turn, position, signal: abortSignal })
    if (watched.kind === 'stop') return { status: ETurnStatus.Idle, runId }
    if (watched.kind === 'rewind') {
      position.resetAssembly()
      continue
    }

    position.seenThrough = state.lastSeq
    const stepBase = state.lastAssistant?.seq ?? 0
    let preparedThrough = position.seenThrough

    const prepareAttempt = async () => {
      const retryIntake = await appendPending({
        intake: deps.intake,
        record,
        ids,
        threadId,
        signal: abortSignal,
      })
      if (!retryIntake.ok) throw retryIntake.cause
      preparedThrough = (await record.loopState({ threadId })).lastSeq
      const prepared = await prepareStepAssembly(preparedAssembly, {
        threadId,
        step: position.modelSteps,
        previous: undefined,
        signal: abortSignal,
      })
      if (prepared.ok && 'assembled' in prepared) position.previous = prepared.assembled
      return prepared
    }

    const opened = await openStep({
      deps,
      preparedAssembly,
      position,
      events,
      threadId,
      runId,
      signal: abortSignal,
      pause,
      onSpend: (usage, billedUsd) => spend.countRelief(usage, billedUsd),
    })
    if (opened.kind === 'failed')
      return { status: ETurnStatus.Failed, runId, message: opened.message, cause: opened.cause }
    if (opened.kind === 'handoff-paused') return { status: ETurnStatus.HandoffPaused, runId }
    if (opened.kind === 'rotated' || opened.kind === 'nudged' || opened.kind === 'reopened') {
      position.resetAssembly()
      continue
    }
    const { assembled, tools } = opened
    const stream = stepStreamerFor({ output: deps.streamOutput, runId, step: position.modelSteps })

    const stepOnce = () =>
      takeModelStepWithRetry({
        model: deps.model,
        call: { purpose: EModelPurpose.Turn, threadId },
        tools,
        onChunk: deps.onChunk,
        streamer: stream,
        assembled,
        signal: abortSignal,
        retry: stepRetryDeps({
          retry: deps.retry,
          onceLedger: deps.onceLedger,
          threadId,
          stepBase,
        }),
        normalizeFailure: deps.normalizeFailure,
        prepare: prepareAttempt,
        ...(pause === undefined ? {} : { pause }),
      })

    const releaseStep = pause?.beginStepSettle()
    try {
      const step = { ...turn, position, spend, stepOnce, signal: abortSignal }
      const stepped = await takeTurnStep(step)
      if ('status' in stepped) return stepped

      position.settleAttempted = undefined
      if (stepped.ok && preparedThrough !== position.seenThrough) {
        position.previous = undefined
        position.seenThrough = preparedThrough
      }

      spend.countStep(
        stepped.ok ? stepped.result.usage : undefined,
        stepped.ok ? stepped.result.billedUsd : undefined,
      )

      if (!stepped.ok) {
        return { status: ETurnStatus.Failed, runId, message: stepped.message, cause: stepped.cause }
      }
      await deps.waitState?.admitted({ threadId })
      if (stepped.result.toolCalls.length === 0) await placements?.readyForReply()

      if (abortSignal.aborted) {
        await recordAbandonedStep({
          deps,
          threadId,
          runId,
          result: stepped.result,
          events,
          seenThrough: position.seenThrough,
          stopped: abortSignal.reason === OPERATOR_STOP_REASON,
          cwd: directory,
        })
        return interrupted()
      }

      const taken = {
        result: stepped.result,
        model: deps.model,
        sizes: requestSizeOf({ assembled: stepped.assembled ?? assembled, tools }),
        cwd: directory,
        ...(deps.preferBilledUsd === undefined ? {} : { preferBilledUsd: deps.preferBilledUsd }),
      }
      const drafts = dedupeCallIds({ drafts: draftsFor(taken), taken: callIdsIn(events) })
      if (drafts.length > 0) await record.append({ threadId, runId, drafts })

      for (const draft of drafts) {
        if (draft.type === 'tool-called')
          position.committedCalls.push({ callId: draft.callId, name: draft.name })
      }
      if (stepped.result.toolCalls.length > 0) {
        position.silentSteps = 0
        position.silentRetries = 0
        continue
      }

      const quiet = await closeQuietStep({
        deps,
        position,
        stepped: stepped.result,
        threadId,
        runId,
        signal: abortSignal,
        interrupted,
      })
      if (quiet.kind === 'continue') continue
      return quiet.outcome
    } finally {
      releaseStep?.()
    }
  }
}
