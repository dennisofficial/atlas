import { ERunState, type DaemonFrame, type HostFrame } from '@dltech/atlas-protocol'
import type { CallTimers } from './remote-calls'

const DELIVERY_GRACE_MS = 10_000

type Delivery = { timer: unknown; replay: boolean }

export class ExecDelivery {
  private readonly waiting = new Map<string, Delivery>()

  constructor(private readonly args: { timers: CallTimers; onStall(): void }) {}

  sent(frame: HostFrame): void {
    if (frame.kind === 'cancel') return this.clear(frame.key)
    if (frame.kind !== 'run' || frame.op.op !== 'exec') return
    if (frame.op.deadlineMs === undefined || frame.op.shellId === undefined) return
    this.arm({ key: frame.key, deadlineMs: frame.op.deadlineMs })
  }

  received(frame: DaemonFrame): void {
    if (frame.kind === 'result') return this.clear(frame.key)
    if (frame.kind === 'error' && frame.key !== undefined) return this.clear(frame.key)
    if (frame.kind !== 'run-reply' && frame.kind !== 'output') return
    const delivery = this.waiting.get(frame.key)
    if (!delivery) return
    if (frame.kind === 'run-reply' ? frame.state === ERunState.Done : delivery.replay) {
      this.arm({ key: frame.key })
    }
  }

  reset(): void {
    for (const key of this.waiting.keys()) this.clear(key)
  }

  private clear(key: string): void {
    const delivery = this.waiting.get(key)
    if (!delivery) return
    this.args.timers.clearTimeout(delivery.timer)
    this.waiting.delete(key)
  }

  private arm(args: { key: string; deadlineMs?: number }): void {
    this.clear(args.key)
    const timer = this.args.timers.setTimeout(
      this.args.onStall,
      (args.deadlineMs ?? 0) + DELIVERY_GRACE_MS,
    )
    this.waiting.set(args.key, { timer, replay: args.deadlineMs === undefined })
  }
}
