import type { PrepareResult } from '../holder/ports'

export type WorkspaceGateOutcome =
  | { state: 'prepared' }
  | { state: 'failed'; message: string }
  | { state: 'aborted' }

export const POD_WAIT_INTERRUPTED = 'interrupted while waiting for the pod'

export type WorkspaceGateSettled = 'pending' | 'prepared' | 'failed'

const ABORTED = Symbol('aborted')

const PREPARED: PrepareResult = { ok: true }

const failedOf = (error: unknown): PrepareResult => ({
  ok: false,
  reason: error instanceof Error ? error.message : String(error),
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
    void attempt.then(
      (outcome) => {
        this.phase = outcome.ok ? 'prepared' : 'failed'
      },
      () => {
        this.phase = 'failed'
      },
    )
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
      if (!outcome.ok) {
        return { state: 'failed', message: `the workspace failed to prepare: ${outcome.reason}` }
      }
      const held = await raceAbort({ attempt: this.holds.then(() => this.checks), signal })
      if (held === ABORTED) return { state: 'aborted' }
      if (!held.ok) {
        return { state: 'failed', message: `the workspace failed to prepare: ${held.reason}` }
      }
      return { state: 'prepared' }
    } finally {
      this.waiting -= 1
    }
  }
}
