import type { TurnControls } from './controls'
import type { SdkIntake } from './intake'
import { laneDraftOf } from './lanes'
import type { RunningTurn } from './running-turn'
import type { AgentRuntime } from './runtime'
import type { SendInput, TurnResult } from './types'

export class TurnInbox<T> {
  constructor(
    private readonly args: {
      runtime: AgentRuntime | undefined
      controls: TurnControls<T>
      intake: SdkIntake
      running: () => RunningTurn<T> | undefined
      start: (input: SendInput) => Promise<TurnResult<T>>
    },
  ) {}

  async deliver(input: SendInput): Promise<unknown> {
    if (this.args.runtime) return this.args.intake.post(laneDraftOf(input))
    const running = this.args.running()
    if (running?.controller.signal.aborted) await running.result
    return this.send(input)
  }

  async deliverIntoRunning(input: SendInput): Promise<boolean> {
    if (this.args.runtime) {
      if (!this.busy()) return false
      await this.args.intake.post(laneDraftOf(input))
      return true
    }
    const running = this.args.running()
    if (running === undefined || !running.acceptsInput()) return false
    running.revision++
    if (running.opening) running.opening.push(input)
    else await this.args.intake.enqueue({ drafts: [laneDraftOf(input)] })
    return true
  }

  busy(): boolean {
    return this.args.running()?.acceptsInput() === true
  }

  async send(input: SendInput): Promise<TurnResult<T>> {
    const running = this.args.running()
    if (!running) return this.args.start(input)
    const aborted = running.controller.signal.aborted
    if (running.finishing || running.stopping || (aborted && this.args.controls.stopped)) {
      await running.result
      return this.send(input)
    }
    if (aborted || running.cancelled) return running.result
    if (running.sealed) {
      await running.result
      return this.send(input)
    }
    running.revision++
    if (running.opening) running.opening.push(input)
    else await this.args.intake.enqueue({ drafts: [laneDraftOf(input)] })
    return running.result
  }
}
