import {
  chainHash,
  isVisible,
  type Event,
  type RecordEvent,
  type VisibilityState,
} from '@dltech/atlas-core'

import { LazyLoad } from './lazy-load'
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
  private loopsLoaded = true
  private baseLoad: LazyLoad | undefined
  private contextLoad: LazyLoad | undefined
  private generation = 0
  private readonly loops = new RecordLoopEvents()

  reset(args: {
    events: RecordEvent[]
    floor: number
    ceiling: number
    pendingBase?: boolean | undefined
    visibility: VisibilityState
    resolved: Resolver
  }): void {
    this.generation += 1
    this.events = args.events
    this.floor = args.floor
    this.ceiling = args.ceiling
    this.loaded = true
    this.loopsLoaded = args.pendingBase !== true
    this.baseLoad = undefined
    this.contextLoad = undefined
    this.loops.reset()
    for (const event of args.events) {
      if (isVisible(args.visibility, event)) this.loops.add({ resolved: args.resolved(event) })
    }
  }

  loadLater(args: {
    load: () => Promise<readonly RecordEvent[]>
    loadContext?: (() => Promise<readonly RecordEvent[]>) | undefined
    now?: (() => number) | undefined
    onContextLoaded?: ((laps: { loadMs: number; prependMs: number }) => void) | undefined
    visibility: () => VisibilityState
    resolved: Resolver
  }): void {
    const generation = this.generation
    this.loaded = false
    this.loopsLoaded = false
    this.baseLoad = new LazyLoad(async () => {
      const base = await args.load()
      if (generation !== this.generation) return
      this.settle({ base, visibility: args.visibility(), resolved: args.resolved })
    })
    const { loadContext } = args
    this.contextLoad =
      loadContext === undefined
        ? undefined
        : new LazyLoad(async () => {
            const now = args.now ?? (() => 0)
            const startedAt = now()
            const context = await loadContext()
            if (generation !== this.generation || this.loopsLoaded) return
            const loadedAt = now()
            this.loops.prepend(
              context.filter((event) => isVisible(args.visibility(), event)).map(args.resolved),
            )
            this.loopsLoaded = true
            args.onContextLoaded?.({ loadMs: loadedAt - startedAt, prependMs: now() - loadedAt })
          })
  }

  settle(args: {
    base: readonly RecordEvent[]
    visibility: VisibilityState
    resolved: Resolver
  }): void {
    this.events = [...args.base, ...this.events]
    if (!this.loopsLoaded) {
      this.loops.prepend(
        args.base.filter((event) => isVisible(args.visibility, event)).map(args.resolved),
      )
    }
    this.loaded = true
    this.loopsLoaded = true
  }

  push(args: { event: RecordEvent; resolved: RecordEvent; visible: boolean }): void {
    this.events.push(args.event)
    if (args.visible) this.loops.add({ resolved: args.resolved })
  }

  ready(): Promise<void> {
    return this.baseLoad?.start() ?? Promise.resolve()
  }

  loopsReady(): Promise<void> {
    if (this.loopsLoaded) return Promise.resolve()
    return (this.contextLoad ?? this.baseLoad)?.start() ?? Promise.resolve()
  }

  whenLoaded(): Promise<void> {
    return this.baseLoad?.done ?? Promise.resolve()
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

  private requireLoopsBelow(seq: number): void {
    if (!this.loopsLoaded && seq <= this.ceiling) throw new WindowNotLoadedError()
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
    this.requireLoopsBelow(this.floor)
    return this.loops.handOut()
  }

  loopEventsAfter(seq: number): Event[] {
    this.requireLoopsBelow(seq + 1)
    return this.loops.after(seq)
  }
}
