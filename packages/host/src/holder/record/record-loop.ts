import { toLoopEvent, type Event, type RecordEvent } from '@dltech/atlas-core'

import { firstIndexAfter } from './seq-index'

export class RecordLoopEvents {
  private loops: Event[] = []
  private handedOut = false

  reset(): void {
    this.loops = []
    this.handedOut = false
  }

  add(args: { resolved: RecordEvent }): void {
    const loop = toLoopEvent({ event: args.resolved })
    if (loop === undefined) return
    if (this.handedOut) {
      this.loops = this.loops.slice()
      this.handedOut = false
    }
    this.loops.push(loop)
  }

  prepend(resolved: readonly RecordEvent[]): void {
    const earlier = resolved.flatMap((event) => {
      const loop = toLoopEvent({ event })
      return loop === undefined ? [] : [loop]
    })
    this.loops = [...earlier, ...this.loops]
    this.handedOut = false
  }

  handOut(): Event[] {
    this.handedOut = true
    return this.loops
  }

  after(seq: number): Event[] {
    return this.loops.slice(firstIndexAfter({ items: this.loops, seq }))
  }
}
