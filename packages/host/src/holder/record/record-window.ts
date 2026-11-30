import {
  chainHash,
  isVisible,
  type Event,
  type RecordEvent,
  type VisibilityState,
} from '@dltech/atlas-core'

import { RecordLoopEvents } from './record-loop'
import { firstIndexAfter, itemAtSeq } from './seq-index'

export class WindowNotLoadedError extends Error {
  constructor() {
    super('the record window below the claimed head is still loading')
  }
}

export class BelowWindowError extends Error {
  constructor(args: { fromSeq: number; floor: number }) {
    super(`the record window starts at ${args.floor}; it holds nothing at or below ${args.fromSeq}`)
  }
}

type Resolver = (event: RecordEvent) => RecordEvent

export class RecordWindow {
  private events: RecordEvent[] = []
  private floor = 1
  private ceiling = 0
  private loaded = true
  private pending: Promise<void> = Promise.resolve()
  private starter: (() => void) | undefined
  private generation = 0
  private readonly loops = new RecordLoopEvents()

  reset(args: {
    events: RecordEvent[]
    floor: number
    ceiling: number
    visibility: VisibilityState
    resolved: Resolver
  }): void {
    this.generation += 1
    this.events = args.events
    this.floor = args.floor
    this.ceiling = args.ceiling
    this.loaded = true
    this.pending = Promise.resolve()
    this.loops.reset()
    for (const event of args.events) {
      if (isVisible(args.visibility, event)) this.loops.add({ resolved: args.resolved(event) })
    }
  }

  loadLater(args: {
    load: () => Promise<readonly RecordEvent[]>
    visibility: () => VisibilityState
    resolved: Resolver
  }): void {
    const generation = this.generation
    this.loaded = false
    this.pending = new Promise<void>((resolve, reject) => {
      let started = false
      this.starter = () => {
        if (started) return
        started = true
        args
          .load()
          .then((base) => {
            if (generation === this.generation) {
              this.settle({ base, visibility: args.visibility(), resolved: args.resolved })
            }
          })
          .then(resolve, reject)
      }
    })
    this.pending.catch(() => undefined)
  }

  settle(args: {
    base: readonly RecordEvent[]
    visibility: VisibilityState
    resolved: Resolver
  }): void {
    this.events = [...args.base, ...this.events]
    this.loops.prepend(
      args.base.filter((event) => isVisible(args.visibility, event)).map(args.resolved),
    )
    this.loaded = true
  }

  push(args: { event: RecordEvent; resolved: RecordEvent; visible: boolean }): void {
    this.events.push(args.event)
    if (args.visible) this.loops.add({ resolved: args.resolved })
  }

  ready(): Promise<void> {
    this.starter?.()
    return this.pending
  }

  whenLoaded(): Promise<void> {
    return this.pending
  }

  isLoaded(): boolean {
    return this.loaded
  }

  floorSeq(): number {
    return this.floor
  }

  private requireBelow(seq: number): void {
    if (!this.loaded && seq <= this.ceiling) throw new WindowNotLoadedError()
  }

  all(): readonly RecordEvent[] {
    this.requireBelow(this.floor)
    return this.events
  }

  loadedEvents(): readonly RecordEvent[] {
    return this.events
  }

  tail(fromSeq: number): readonly RecordEvent[] {
    if (fromSeq < this.floor - 1) throw new BelowWindowError({ fromSeq, floor: this.floor })
    this.requireBelow(fromSeq + 1)
    return this.events.slice(firstIndexAfter({ items: this.events, seq: fromSeq }))
  }

  hashAt(seq: number): string | undefined {
    this.requireBelow(seq)
    const event = itemAtSeq({ items: this.events, seq })
    return event === undefined ? undefined : chainHash(event)
  }

  loopEvents(): Event[] {
    this.requireBelow(this.floor)
    return this.loops.handOut()
  }

  loopEventsAfter(seq: number): Event[] {
    this.requireBelow(seq + 1)
    return this.loops.after(seq)
  }
}
