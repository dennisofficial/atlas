import { ETurnStatus } from '@dltech/atlas-agent'

import type { RunningTurn } from './running-turn'
import type { SendInput, TurnResult } from './types'

export type ContinuationArgs<T> = {
  start: (inputs: readonly SendInput[]) => Promise<TurnResult<T>>
  enqueue: (inputs: readonly SendInput[]) => Promise<void>
  unread: () => Promise<boolean>
  clear: (running: RunningTurn<T>) => void
  reportFailure: (error: unknown) => void
}

const activeOf = (status: ETurnStatus | undefined): boolean =>
  status === ETurnStatus.Completed || status === ETurnStatus.Failed

export class TurnContinuation<T> {
  private blocked = false

  constructor(private readonly args: ContinuationArgs<T>) {}

  settle(running: RunningTurn<T>, failed: boolean): Promise<void> {
    return this.run(running, failed).catch((error: unknown) => {
      this.args.reportFailure(error)
      this.args.clear(running)
    })
  }

  private async run(running: RunningTurn<T>, failed: boolean): Promise<void> {
    if (running.modelSteps > 0) this.blocked = false
    const first = running.gate.takeDeferred()
    const unread = await this.args.unread()
    const late = running.gate.takeDeferred()
    const inputs = [...first, ...late]
    if (inputs.length === 0 && !unread) {
      this.args.clear(running)
      return
    }
    if (!this.canChain(running, failed, inputs.length > 0)) {
      if (inputs.length > 0) await this.args.enqueue(inputs)
      this.args.clear(running)
      return
    }
    if (running.modelSteps === 0) this.blocked = true
    void this.args.start(inputs).catch(this.args.reportFailure)
  }

  private canChain(running: RunningTurn<T>, failed: boolean, hasInputs: boolean): boolean {
    if (this.blocked) return false
    if (failed) return true
    const status = running.settledResult?.status
    if (status === ETurnStatus.Interrupted) return hasInputs
    return activeOf(status)
  }
}
