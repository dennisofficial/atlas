import { logFieldsOf } from '@dltech/atlas-observability'

import type { HeldSessionDeps } from './held-session-deps'

export class HeldStartHold {
  private until: string | null = null
  private timer: unknown

  constructor(
    private readonly args: {
      deps: HeldSessionDeps
      epoch(): number
      interrupt(): void
      request(): void
    },
  ) {}

  adopt(holdUntil: string | null): void {
    this.until = holdUntil
  }

  current(): string | null {
    return this.until
  }

  watch(): void {
    this.clearTimer()
    if (this.until === null) return
    const remainingMs = Date.parse(this.until) - this.args.deps.timers.now()
    if (remainingMs <= 0) return
    this.timer = this.args.deps.timers.setTimeout(() => {
      this.timer = undefined
      this.args.interrupt()
      this.args.request()
    }, remainingMs)
  }

  clearTimer(): void {
    if (this.timer === undefined) return
    this.args.deps.timers.clearTimeout(this.timer)
    this.timer = undefined
  }

  async clear(): Promise<void> {
    if (this.until === null) return
    this.until = null
    this.clearTimer()
    try {
      await this.args.deps.plane.clearStartHold({
        sessionId: this.args.deps.sessionId,
        epoch: this.args.epoch(),
      })
    } catch (error) {
      this.args.deps.log?.warn({
        source: 'holder.hold',
        message: `clearing the start hold of ${this.args.deps.sessionId} failed`,
        ...logFieldsOf({ error }),
      })
    }
  }
}
