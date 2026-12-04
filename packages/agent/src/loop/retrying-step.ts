import {
  DEFAULT_RETRY_POLICY,
  EFailover,
  EProviderFailureKind,
  EProviderFailureScope,
  EProviderRetry,
  planRetry,
  retryReasonOf,
  rotatesOn,
  type Assembled,
  type ChunkFilter,
  type ModelPort,
  type ModelStepResult,
  type NormalizedProviderFailure,
  type RetryPolicy,
  type ToolDeclaration,
} from '@dltech/atlas-core'

import type { PauseSignal } from './pause-signal'
import { preparedFailureMessage, type PreparedStep } from './step-prepare'

import { blockedErrorOf, type ModelAdmissionBlockedError } from '../model/admission-blocked'
import { causeChainOf } from '../model/cause-chain'
import type { NormalizeFailure } from '../model/run-failure'
import { takeModelStep, type SteppedTurn } from './model-step'
import type { StepStreamer } from './streamed-chunks'
import {
  HandoffAborted,
  interruptibleSleep,
  recordedWaitMs,
  settleRecordedDeadline,
  sleepUnlessAborted,
  throwIfHandoff,
  throwIfPaused,
  type BackoffWait,
  type RetryLedgerRef,
  type Waiting,
} from './retry-ledger'

export type { RetryNotice, Waiting } from './retry-ledger'
export { sleepUnlessAborted } from './retry-ledger'

export type ClockJumpDetector = {
  onJump: (callback: (gapMs: number) => void) => () => void
}

export type RetryDeps = {
  policy?: RetryPolicy | undefined
  onWaiting?: Waiting | undefined
  sleep?: ((args: BackoffWait) => Promise<void>) | undefined
  jitter?: (() => number) | undefined
  clockJumps?: ClockJumpDetector | undefined
  log?:
    | ((entry: {
        attempt: number
        maxAttempts: number
        reason: string
        willRetry: boolean
        error: unknown
      }) => void)
    | undefined
  failover?: (() => boolean) | undefined
  now?: (() => number) | undefined
  ledger?: RetryLedgerRef | undefined
}

type StepAttempt =
  | { ok: true; result: ModelStepResult; assembled: Assembled }
  | {
      ok: false
      message: string
      cause: unknown
      thrown: boolean
      blocked?: ModelAdmissionBlockedError | undefined
    }

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

/**
 * `takeModelStep` only converts `ModelStreamError` into a returned failure and rethrows anything
 * else, so a request that fails before the stream opens — a 429 or a refused connection on the
 * initial call — arrives as a throw rather than a result. Both are retried; only a throw is
 * rethrown when the retries run out, so a caller that expected an exception still gets one.
 */
async function attemptModelStep(args: {
  model: ModelPort
  tools: readonly ToolDeclaration[]
  onChunk: ChunkFilter | undefined
  assembled: Assembled
  signal: AbortSignal
}): Promise<StepAttempt> {
  try {
    const stepped = await takeModelStep(args)
    if (stepped.ok) return { ok: true, result: stepped.result, assembled: args.assembled }
    return {
      ok: false,
      message: stepped.message,
      cause: stepped.cause,
      thrown: false,
      blocked: blockedErrorOf(causeChainOf(stepped.cause)),
    }
  } catch (error) {
    return {
      ok: false,
      message: messageOf(error),
      cause: error,
      thrown: true,
      blocked: blockedErrorOf(causeChainOf(error)),
    }
  }
}

const asksToGiveUp = (failure: NormalizedProviderFailure, spent: boolean): boolean => {
  if (failure.retry === EProviderRetry.Transient) return spent
  return (
    failure.scope === EProviderFailureScope.Credential &&
    (failure.kind === EProviderFailureKind.Quota || failure.kind === EProviderFailureKind.Auth)
  )
}

/**
 * A clock jump cuts the in-progress backoff short so a woken machine retries on fresh
 * connections, but it never refunds attempts: five provider attempts is a hard cap per step.
 */
export async function takeModelStepWithRetry(args: {
  model: ModelPort
  tools: readonly ToolDeclaration[]
  onChunk: ChunkFilter | undefined
  streamer?: StepStreamer | undefined
  assembled: Assembled
  signal: AbortSignal
  retry?: RetryDeps | undefined
  normalizeFailure: NormalizeFailure
  prepare?: (() => Promise<PreparedStep>) | undefined
  pause?: PauseSignal | undefined
}): Promise<SteppedTurn> {
  const policy = args.retry?.policy ?? DEFAULT_RETRY_POLICY
  const sleep = args.retry?.sleep ?? sleepUnlessAborted
  const jitter = args.retry?.jitter ?? Math.random
  const now = args.retry?.now ?? Date.now
  const failover = args.retry?.failover

  let wake = new AbortController()
  const stopWatching = args.retry?.clockJumps?.onJump(() => wake.abort())
  const handoff = new AbortController()
  const paused = new AbortController()
  let handoffAborted = false
  const stopModelAbort = args.pause?.onModelAbort(() => {
    handoffAborted = true
    handoff.abort()
  })
  const stopPause = args.pause?.onPause(() => paused.abort())
  const modelSignal =
    args.pause === undefined ? args.signal : AbortSignal.any([args.signal, handoff.signal])
  const sleepSignal =
    args.pause === undefined
      ? args.signal
      : AbortSignal.any([args.signal, handoff.signal, paused.signal])

  try {
    let attempts = 0
    let gaveUp = false
    let assembled = args.assembled
    const tried = new Set<string>()
    const ledger = args.retry?.ledger

    if (ledger !== undefined) {
      attempts = await settleRecordedDeadline({
        ref: ledger,
        nowMs: now(),
        maxAttempts: policy.maxAttempts,
        onWaiting: args.retry?.onWaiting,
        sleep: async (ms) => {
          await interruptibleSleep({
            ms,
            callerSignal: sleepSignal,
            jumpSignal: wake.signal,
            sleep,
          })
          if (wake.signal.aborted) wake = new AbortController()
        },
      })
      throwIfHandoff(args.signal)
      throwIfPaused(args.pause)
      if (args.signal.aborted) {
        return {
          ok: false,
          message: 'aborted while waiting out a recorded retry deadline',
          cause: args.signal.reason,
        }
      }
    }

    for (;;) {
      handoffAborted = false
      const run = (onChunk: ChunkFilter | undefined) => {
        const ended = args.pause?.beginModelStep()
        if (args.pause !== undefined && ended === undefined) throw new HandoffAborted()
        return attemptModelStep({
          model: args.model,
          tools: args.tools,
          onChunk,
          assembled,
          signal: modelSignal,
        }).finally(() => ended?.())
      }
      const attempt =
        args.streamer === undefined
          ? await run(args.onChunk)
          : await args.streamer.attempt({ filter: args.onChunk, signal: modelSignal, run })

      if (attempt.ok) return handoffAborted ? { ...attempt, handoffAborted: true } : attempt

      const settled = (): SteppedTurn => {
        if (attempt.thrown) throw attempt.cause
        return { ok: false, message: attempt.message, cause: attempt.cause }
      }

      const stoppedByPrepare = async (): Promise<SteppedTurn | undefined> => {
        if (args.prepare === undefined) return undefined
        try {
          args.signal.throwIfAborted()
          const prepared = await args.prepare()
          if (!prepared.ok) return { ok: false, ...preparedFailureMessage(prepared) }
          assembled = prepared.assembled
          return undefined
        } catch (error) {
          throwIfHandoff(args.signal)
          if (args.signal.aborted) return settled()
          return { ok: false, message: messageOf(error), cause: error }
        }
      }

      throwIfHandoff(args.signal)
      throwIfPaused(args.pause)
      if (args.signal.aborted) return settled()

      if (attempt.blocked !== undefined) {
        return {
          ok: false,
          message: attempt.message,
          cause: attempt.cause,
          blocked: attempt.blocked,
        }
      }

      attempts += 1

      const nowMs = now()
      const failure = args.normalizeFailure({
        cause: attempt.cause,
        message: attempt.message,
        providerId: args.model.identity.id,
        modelId: args.model.identity.modelId,
        cancelled: args.signal.aborted,
        nowMs,
      })
      const decision = planRetry({ failure, attempts, policy, jitter: jitter(), nowMs })

      if (!decision.retry) {
        const rotation = rotatesOn(failure)
          ? await args.model.failover?.({ failure, tried: [...tried] })
          : undefined
        if (rotation?.type === EFailover.Switched && !tried.has(rotation.left)) {
          tried.add(rotation.left)
          args.retry?.log?.({
            attempt: attempts,
            maxAttempts: policy.maxAttempts,
            reason: retryReasonOf(failure) ?? 'non-retryable',
            willRetry: true,
            error: attempt.cause,
          })
          attempts = 0
          const halted = await stoppedByPrepare()
          if (halted !== undefined) return halted
          continue
        }
        const mayConsult = !gaveUp && asksToGiveUp(failure, attempts >= policy.maxAttempts)
        if (mayConsult) gaveUp = true
        const consulted = mayConsult && failover?.() === true
        args.retry?.log?.({
          attempt: attempts,
          maxAttempts: policy.maxAttempts,
          reason: retryReasonOf(failure) ?? 'non-retryable',
          willRetry: consulted,
          error: attempt.cause,
        })
        if (!consulted) return settled()
        attempts = 0
        continue
      }

      args.retry?.log?.({
        attempt: attempts,
        maxAttempts: policy.maxAttempts,
        reason: decision.reason,
        willRetry: true,
        error: attempt.cause,
      })
      args.retry?.onWaiting?.({
        attempt: attempts,
        maxAttempts: policy.maxAttempts,
        delayMs: decision.delayMs,
        reason: decision.reason,
      })

      const waitMs =
        ledger === undefined
          ? decision.delayMs
          : await recordedWaitMs({
              ref: ledger,
              attempt: attempts,
              delayMs: decision.delayMs,
              reason: decision.reason,
              nowMs,
              now,
            })
      await interruptibleSleep({
        ms: waitMs,
        callerSignal: sleepSignal,
        jumpSignal: wake.signal,
        sleep,
        reason: decision.reason,
        attempt: attempts,
      })
      if (wake.signal.aborted) wake = new AbortController()
      throwIfHandoff(args.signal)
      throwIfPaused(args.pause)
      if (args.signal.aborted) return settled()

      const halted = await stoppedByPrepare()
      if (halted !== undefined) return halted
    }
  } finally {
    stopWatching?.()
    stopModelAbort?.()
    stopPause?.()
  }
}
