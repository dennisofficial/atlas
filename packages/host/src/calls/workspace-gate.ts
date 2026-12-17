import { messageOf } from '@dltech/atlas-core'

import type { PrepareResult } from '../holder/ports'
import type { WakeWaitResult } from '../holder/held-wake'
import { sandboxWakeFailureOf, type SandboxWakeFailure } from './errors'

export type WorkspaceGateOutcome =
  | { state: 'prepared' }
  | { state: 'failed'; message: string; wakeFailure?: SandboxWakeFailure | undefined }
  | { state: 'aborted' }

export const POD_WAIT_INTERRUPTED = 'interrupted while waiting for the pod'

export type WorkspaceGateSettled = 'pending' | 'prepared' | 'failed'

export enum EPodWait {
  Up = 'up',
  Settled = 'settled',
  Aborted = 'aborted',
}

type PodReached = { promise: Promise<void>; resolve(): void }

const podReachedOf = (): PodReached => {
  const reached = Promise.withResolvers<void>()
  reached.resolve()
  return reached
}

const ABORTED = Symbol('aborted')

const PREPARED: PrepareResult = { ok: true }

const failedOf = (error: unknown): PrepareResult => {
  const wakeFailure = sandboxWakeFailureOf(error)
  return {
    ok: false,
    reason: messageOf(error),
    ...(wakeFailure === undefined ? {} : { wakeFailure }),
  }
}

const failedOutcomeOf = (result: Extract<PrepareResult, { ok: false }>): WorkspaceGateOutcome => ({
  state: 'failed',
  message: `the workspace failed to prepare: ${result.reason}`,
  ...(result.wakeFailure === undefined ? {} : { wakeFailure: result.wakeFailure }),
})

type Raced = PrepareResult | typeof ABORTED

const raceAbort = (args: {
  attempt: Promise<PrepareResult>
  signal: AbortSignal | undefined
}): Promise<Raced> => {
  const { signal } = args
  if (signal === undefined) return args.attempt
  if (signal.aborted) return Promise.resolve(ABORTED)
  return new Promise<Raced>((resolve, reject) => {
    const onAbort = (): void => resolve(ABORTED)
    signal.addEventListener('abort', onAbort, { once: true })
    void args.attempt.then(
      (outcome) => {
        signal.removeEventListener('abort', onAbort)
        resolve(outcome)
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort)
        reject(error)
      },
    )
  })
}

export class WorkspaceGate {
  private attempt: Promise<PrepareResult> = Promise.resolve({ ok: true })
  private phase: WorkspaceGateSettled = 'prepared'
  private waiting = 0
  private holds: Promise<void> = Promise.resolve()
  private checks: Promise<PrepareResult> = Promise.resolve(PREPARED)
  private podReached: PodReached = podReachedOf()
  wakeRow: Promise<WakeWaitResult> | undefined

  get blocked(): boolean {
    return this.waiting > 0
  }

  get result(): Promise<PrepareResult> {
    return this.attempt
  }

  get settled(): WorkspaceGateSettled {
    return this.phase
  }

  arm(attempt: Promise<PrepareResult>): void {
    this.attempt = attempt
    this.phase = 'pending'
    this.wakeRow = undefined
    this.podReached = Promise.withResolvers<void>()
    void attempt.then(
      (outcome) => {
        this.phase = outcome.ok ? 'prepared' : 'failed'
      },
      () => {
        this.phase = 'failed'
      },
    )
  }

  markPodUp(): void {
    this.podReached.resolve()
  }

  waitForPod(signal?: AbortSignal | undefined): Promise<EPodWait> {
    if (signal?.aborted === true) return Promise.resolve(EPodWait.Aborted)
    return new Promise<EPodWait>((resolve) => {
      const finish = (state: EPodWait): void => {
        signal?.removeEventListener('abort', handleAbort)
        resolve(state)
      }
      const handleAbort = (): void => finish(EPodWait.Aborted)
      signal?.addEventListener('abort', handleAbort, { once: true })
      void this.podReached.promise.then(() => finish(EPodWait.Up))
      void this.attempt.then(
        () => finish(EPodWait.Settled),
        () => finish(EPodWait.Settled),
      )
    })
  }

  hold(until: Promise<void>): void {
    const settled = until.catch(() => undefined)
    this.holds = Promise.all([this.holds, settled]).then(() => undefined)
  }

  require(check: Promise<PrepareResult>): void {
    const settled = check.catch(failedOf)
    this.checks = Promise.all([this.checks, settled]).then(([earlier, latest]) =>
      earlier.ok ? latest : earlier,
    )
  }

  async wait(signal?: AbortSignal | undefined): Promise<WorkspaceGateOutcome> {
    this.waiting += 1
    try {
      const outcome = await raceAbort({ attempt: this.attempt, signal })
      if (outcome === ABORTED) return { state: 'aborted' }
      if (!outcome.ok) return failedOutcomeOf(outcome)
      const held = await raceAbort({ attempt: this.holds.then(() => this.checks), signal })
      if (held === ABORTED) return { state: 'aborted' }
      if (!held.ok) return failedOutcomeOf(held)
      return { state: 'prepared' }
    } finally {
      this.waiting -= 1
    }
  }
}
