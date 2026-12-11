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
  interruptedOutcome: () => TurnOutcome
  resolveModel: () => Promise<void>
}

type Running = { promise: Promise<TurnOutcome>; controller: AbortController }

export class TurnDriver {
  private readonly args: TurnDriverArgs
  private running: Running | undefined
  private aborting = false

  constructor(args: TurnDriverArgs) {
    this.args = args
  }

  send(input: string | { text: string }): Promise<TurnOutcome> {
    const text = typeof input === 'string' ? input : input.text
    if (this.aborting && this.running !== undefined) return this.running.promise
    this.args.intake.enqueue({ drafts: [saidBody({ text })] })
    if (this.running !== undefined) return this.running.promise
    return this.start()
  }

  interrupt(): void {
    if (this.running === undefined || this.aborting) return
    this.aborting = true
    this.running.controller.abort(OPERATOR_STOP_REASON)
  }

  private start(): Promise<TurnOutcome> {
    const controller = new AbortController()
    const promise = this.drive(controller)
    this.running = { promise, controller }
    return promise
  }

  private async step(controller: AbortController): Promise<TurnOutcome> {
    try {
      return await this.args.runner.runTurn({
        threadId: this.args.threadId,
        signal: controller.signal,
      })
    } catch (error) {
      if (controller.signal.aborted) return this.args.interruptedOutcome()
      throw error
    }
  }

  private async drive(controller: AbortController): Promise<TurnOutcome> {
    try {
      await this.args.resolveModel()
      let outcome = await this.step(controller)
      for (;;) {
        if (outcome.status === ETurnStatus.Interrupted) {
          this.aborting = false
          this.args.intake.clear()
          if (this.running?.controller === controller) this.running = undefined
          this.args.hub.emit({ type: EAgentEvent.TurnEnd, outcome })
          return outcome
        }
        this.aborting = false
        this.args.hub.emit({ type: EAgentEvent.TurnEnd, outcome })
        if (this.args.intake.pending === 0) return outcome
        outcome = await this.step(controller)
      }
    } finally {
      this.aborting = false
      if (this.running?.controller === controller) this.running = undefined
    }
  }
}
