import { saidBody, type ThreadId } from '@dltech/atlas-core'
import { ETurnStatus, OPERATOR_STOP_REASON } from '@dltech/atlas-agent'
import type { LoopTurnRunner, TurnOutcome } from '@dltech/atlas-agent'

import { EAgentEvent, type EventHub } from './events'
import type { SdkIntake } from './intake'

export type TurnDriverArgs = {
  runner: LoopTurnRunner
  intake: SdkIntake
  hub: EventHub
  threadId: ThreadId
}

export class TurnDriver {
  private readonly args: TurnDriverArgs
  private running: { promise: Promise<TurnOutcome>; controller: AbortController } | undefined

  constructor(args: TurnDriverArgs) {
    this.args = args
  }

  send(input: string | { text: string }): Promise<TurnOutcome> {
    const text = typeof input === 'string' ? input : input.text
    this.args.intake.enqueue({ drafts: [saidBody({ text })] })
    if (this.running !== undefined) return this.running.promise
    return this.start()
  }

  interrupt(): void {
    if (this.running === undefined) return
    this.running.controller.abort(OPERATOR_STOP_REASON)
    this.args.intake.clear()
  }

  private start(): Promise<TurnOutcome> {
    const controller = new AbortController()
    const promise = this.drive(controller)
    this.running = { promise, controller }
    return promise
  }

  private async drive(controller: AbortController): Promise<TurnOutcome> {
    try {
      let outcome = await this.args.runner.runTurn({
        threadId: this.args.threadId,
        signal: controller.signal,
      })
      this.args.hub.emit({ type: EAgentEvent.TurnEnd, outcome })
      while (outcome.status !== ETurnStatus.Interrupted && this.args.intake.pending > 0) {
        outcome = await this.args.runner.runTurn({
          threadId: this.args.threadId,
          signal: controller.signal,
        })
        this.args.hub.emit({ type: EAgentEvent.TurnEnd, outcome })
      }
      return outcome
    } finally {
      this.running = undefined
    }
  }
}
