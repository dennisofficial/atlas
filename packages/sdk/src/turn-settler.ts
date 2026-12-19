import { ETurnStatus, type LoopTurnRunner, type TurnOutcome } from '@dltech/atlas-agent'
import type { IdPort, ThreadId } from '@dltech/atlas-core'

import type { TurnControls } from './controls'
import type { EventHub } from './events'
import { driveThread } from './recovery'
import type { RunningTurn } from './running-turn'
import type { TurnResult } from './types'

export class TurnSettler<T> {
  constructor(
    private readonly args: {
      runner: LoopTurnRunner
      hub: EventHub
      threadId: ThreadId
      ids: IdPort
      controls: TurnControls<T>
      reportTurn: (outcome: TurnOutcome) => void
      result: (outcome: TurnOutcome) => Promise<TurnResult<T>>
      interruptedOutcome: () => TurnOutcome
    },
  ) {}

  report(outcome: TurnOutcome): void {
    this.args.reportTurn(outcome)
    this.args.hub.emit({ type: 'turn-end', outcome })
  }

  reportFailure(error: unknown): void {
    this.report({
      status: ETurnStatus.Failed,
      runId: this.args.ids.nextRunId(),
      message: error instanceof Error ? error.message : String(error),
      cause: error,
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
    args.running.gate.close()
    args.running.finishing = true
    const result = await this.args.result(args.outcome)
    try {
      return args.inactive ? result : await this.args.controls.finish(result)
    } finally {
      this.report(args.outcome)
    }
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
