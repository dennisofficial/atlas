import { OPERATOR_STOP_REASON, PauseSignal } from '@dltech/atlas-agent'
import type { RuntimeLease } from './runtime'
import type { ThreadLifecycle } from './thread-lifecycle'
import { TurnGate } from './turn-gate'
import type { SendInput, TurnResult } from './types'

export class RunningTurn<T> {
  readonly controller = new AbortController()
  readonly pause = new PauseSignal()
  readonly gate: TurnGate
  finishing = false
  stopping = false
  modelSteps = 0
  spendMark = 0
  settled = false
  opening: SendInput[] | undefined
  settledResult: TurnResult<T> | undefined
  settling: Promise<void> = Promise.resolve()
  private ready = false
  private lease: RuntimeLease | undefined
  private intent: Promise<number> | undefined
  private readonly lifecycle: ThreadLifecycle
  readonly result: Promise<TurnResult<T>>

  constructor(args: {
    inputs: readonly SendInput[]
    lifecycle: ThreadLifecycle
    enqueue: (input: SendInput) => void
    run: (turn: RunningTurn<T>) => Promise<TurnResult<T>>
  }) {
    this.opening = [...args.inputs]
    this.lifecycle = args.lifecycle
    this.gate = new TurnGate((input) => {
      if (this.opening) {
        this.opening.push(input)
        return
      }
      args.enqueue(input)
    })
    this.result = Promise.resolve().then(() => args.run(this))
  }

  bind(lease: RuntimeLease | undefined): void {
    this.lease = lease
    this.ready = true
    if (this.stopping) this.requestStop()
  }

  requestPause(): void {
    if (this.finishing || this.stopping) return
    this.pause.pause()
    this.pause.abortModelStep()
  }

  requestStop(): void {
    if (this.finishing || this.intent) return
    this.stopping = true
    this.pause.pause()
    if (!this.ready) return
    this.intent = this.lifecycle.intent(this.lease)
    void this.intent.then(
      () => this.controller.abort(OPERATOR_STOP_REASON),
      (error: unknown) => this.controller.abort(error),
    )
  }

  get cancelled(): boolean {
    return this.stopping || this.controller.signal.reason === OPERATOR_STOP_REASON
  }

  get accepting(): boolean {
    return this.gate.accepting && !this.finishing && !this.stopping && !this.cancelled
  }

  async settleCancellation(): Promise<void> {
    await this.lifecycle.cancel({ lease: this.lease, through: await this.intent })
  }
}
