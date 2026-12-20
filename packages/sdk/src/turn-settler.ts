import { ETurnStatus, type LoopTurnRunner, type TurnOutcome } from '@dltech/atlas-agent'
import type { IdPort, RunId, ThreadId } from '@dltech/atlas-core'

import type { TurnControls } from './controls'
import type { EventHub } from './events'
import { driveThread } from './recovery'
import type { RunningTurn } from './running-turn'
import type { TurnCost } from './spend-ledger'
import { withSpend } from './turn-error'
import type { TurnResult } from './types'

export class TurnSettler<T> {
  constructor(
    private readonly args: {
      runner: LoopTurnRunner
      hub: EventHub
      threadId: ThreadId
      ids: IdPort
      controls: TurnControls
      reportTurn: (outcome: TurnOutcome) => void
      result: (outcome: TurnOutcome, spendMark: number) => Promise<TurnResult<T>>
      turnSpend: (mark: number) => TurnCost | undefined
      interruptedOutcome: () => TurnOutcome
    },
  ) {}

  report(outcome: TurnOutcome): void {
    this.args.reportTurn(outcome)
    this.args.hub.emit({ type: 'turn-end', outcome })
  }

  reportFailure(args: {
    error: unknown
    running?: RunningTurn<T> | undefined
    runId?: RunId | undefined
  }): void {
    if (args.running !== undefined) args.running.settled = true
    this.report({
      status: ETurnStatus.Failed,
      runId: args.runId ?? this.args.ids.nextRunId(),
      message: args.error instanceof Error ? args.error.message : String(args.error),
      cause: args.error,
    })
  }

  async step(args: { running: RunningTurn<T>; resume: boolean }): Promise<TurnOutcome> {
    const {
      running: { controller, pause },
      resume,
    } = args
    try {
      return await driveThread({
        runner: this.args.runner,
        threadId: this.args.threadId,
        signal: controller.signal,
        pause,
        resume,
      })
    } catch (error) {
      if (controller.signal.aborted) return this.args.interruptedOutcome()
      throw error
    }
  }

  async complete(args: {
    running: RunningTurn<T>
    outcome: TurnOutcome
    inactive?: boolean
  }): Promise<TurnResult<T>> {
    const { running, outcome } = args
    running.gate.close()
    running.finishing = true
    let settled: TurnResult<T>
    try {
      const result = await this.args.result(outcome, running.spendMark)
      settled = args.inactive ? result : await this.args.controls.finish(result)
    } catch (error) {
      withSpend({ error, spend: this.args.turnSpend(running.spendMark) })
      this.reportFailure({ error, runId: outcome.runId, running })
      throw error
    }
    running.settled = true
    this.report(outcome)
    return settled
  }

  async cancel(args: { running: RunningTurn<T>; outcome?: TurnOutcome }): Promise<TurnResult<T>> {
    args.running.gate.close()
    const { outcome } = args
    const interrupted =
      outcome?.status === ETurnStatus.Interrupted ? outcome : this.args.interruptedOutcome()
    await args.running.settleCancellation()
    return this.complete({ running: args.running, outcome: interrupted, inactive: true })
  }
}
