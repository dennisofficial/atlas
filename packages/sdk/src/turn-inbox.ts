import type { TurnControls } from './controls'
import type { SdkIntake } from './intake'
import { laneDraftOf, assertSendInput } from './lanes'
import type { RunningTurn } from './running-turn'
import type { AgentRuntime } from './runtime'
import { EAdmission } from './turn-gate'
import type { SendInput, TurnResult } from './types'

export class TurnInbox<T> {
  constructor(
    private readonly args: {
      runtime: AgentRuntime | undefined
      intake: SdkIntake
      controls: TurnControls
      running: () => RunningTurn<T> | undefined
      start: (inputs: readonly SendInput[]) => Promise<TurnResult<T>>
    },
  ) {}

  async deliver(input: SendInput): Promise<unknown> {
    assertSendInput(input)
    if (this.args.runtime) return this.args.intake.post(laneDraftOf(input))
    const running = this.args.running()
    if (running === undefined) {
      void this.args.start([input]).catch(() => undefined)
      return
    }
    running.gate.admit(input, { joinable: !this.refuses(running) })
  }

  async deliverIntoRunning(input: SendInput): Promise<boolean> {
    if (this.args.runtime) return false
    const running = this.args.running()
    if (running === undefined || this.refuses(running) || !running.accepting) return false
    return running.gate.admit(input) === EAdmission.Joined
  }

  busy(): boolean {
    return this.args.running()?.accepting === true
  }

  async send(input: SendInput): Promise<TurnResult<T>> {
    assertSendInput(input)
    const running = this.args.running()
    if (running === undefined) return this.args.start([input])
    const aborted = running.controller.signal.aborted
    if (running.finishing || running.stopping || (aborted && this.args.controls.stopped)) {
      await running.settling
      return this.send(input)
    }
    if (aborted || running.cancelled) {
      running.gate.admit(input, { joinable: false, droppable: true })
      return running.result
    }
    running.gate.admit(input)
    return running.result
  }

  private refuses(running: RunningTurn<T>): boolean {
    return running.cancelled || running.controller.signal.aborted
  }
}
