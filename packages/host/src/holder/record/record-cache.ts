import {
  HOLDER_STATE_TYPES,
  blobRefsOf,
  chainHash,
  editsHistory,
  foldVersionOf,
  initialHostState,
  isSeqRef,
  isVisible,
  queuedSinceOf,
  resolveBody,
  stepHostState,
  type Event,
  type HostState,
  type LogHead,
  type LoopState,
  type RecordEvent,
  type ThreadId,
} from '@dltech/atlas-core'
import type { ControlPlane } from '@dltech/atlas-control'
import type { LogPort } from '@dltech/atlas-observability'

import { eventsBytes } from './record-cache-parts'
import { claimRecord, isWindowMember, type Claimed } from './record-claim'
import { RecordBlobs, fetchMissingBlobs } from './record-blobs'
import { RecordBookkeeping } from './record-bookkeeping'
import { RecordLoadMeter, type RecordLoadReport } from './record-load-meter'
import { RecordLoopEvents } from './record-loop'
import { readEventAtSeq, readPagesOf } from './record-pages'
import { resolveStateRefs } from './record-refs'
import { firstIndexAfter, itemAtSeq } from './seq-index'

export const DEFAULT_FOLD_VERSION = foldVersionOf({ views: [] })

export class BelowWindowError extends Error {
  constructor(args: { fromSeq: number; floor: number }) {
    super(`the record window starts at ${args.floor}; it holds nothing at or below ${args.fromSeq}`)
  }
}

export type RecordCacheArgs = {
  plane: ControlPlane
  threadId: ThreadId
  foldVersion?: string | undefined
  windowed?: boolean | undefined
}

export class RecordCache {
  private state: HostState
  private floor = 1
  private window: RecordEvent[] = []
  private hydrated: RecordEvent[] | undefined = undefined
  private hydrating: { generation: number; run: Promise<readonly RecordEvent[]> } | undefined
  private generation = 0
  private needsReload = false
  private readonly loops = new RecordLoopEvents()
  private readonly book = new RecordBookkeeping(() => this.state.book)
  private blobs = new RecordBlobs()
  private meter = new RecordLoadMeter(() => 0)
  private fetchedBytes = 0
  private retained: number | undefined = undefined
  private head: LogHead = { seq: 0, hash: '' as LogHead['hash'] }
  private claimedPath: Claimed | undefined
  private factValues = new Map<number, unknown>()
  private reloaded: (() => void) | undefined

  constructor(private readonly args: RecordCacheArgs) {
    this.state = { ...initialHostState, threadId: args.threadId }
  }

  static async load(args: RecordCacheArgs & { log?: LogPort | undefined }): Promise<RecordCache> {
    return (await RecordCache.loadMeasured(args)).cache
  }

  static async loadMeasured(
    args: RecordCacheArgs & { log?: LogPort | undefined; now?: (() => number) | undefined },
  ): Promise<{ cache: RecordCache; report: RecordLoadReport }> {
    const meter = new RecordLoadMeter(args.now ?? (() => performance.now()))
    const cache = new RecordCache(args)
    cache.meter = meter
    await cache.claim()
    if (cache.fetchedBytes > 0) {
      args.log?.info({
        source: 'holder.record',
        message: 'resolved blob values into the record cache',
        data: { blobs: cache.blobs.size(), bytes: cache.fetchedBytes },
      })
    }
    return { cache, report: meter.report((cache.claimedPath as Claimed).path) }
  }

  checkpointAtSeq(): number {
    return this.claimedPath?.checkpointAtSeq ?? 0
  }

  loadedFromFold(): boolean {
    return this.claimedPath?.folded === true
  }

  onReloaded(listener: () => void): void {
    this.reloaded = listener
  }

  private async claim(): Promise<void> {
    const claimed = await claimRecord({
      plane: this.args.plane,
      threadId: this.args.threadId,
      foldVersion: this.args.foldVersion ?? DEFAULT_FOLD_VERSION,
      windowed: this.args.windowed ?? true,
      meter: this.meter,
      resolveBlobsOf: (events) => this.resolveBlobsOf(events),
      resolvedEvent: (event) => this.resolvedEvent(event),
    })
    this.meter.shape({
      checkpointAtSeq: claimed.checkpointAtSeq,
      suffixEvents: claimed.suffixEvents,
      windowEvents: claimed.window.length,
    })
    const state = await resolveStateRefs({
      state: claimed.state,
      window: claimed.window,
      load: (seq) => this.readEventAt(seq),
      resolved: (event) => this.resolvedEvent(event),
    })
    this.meter.rebuild(() => this.adopt({ ...claimed, state }))
  }

  private readEventAt(seq: number): Promise<RecordEvent | undefined> {
    return readEventAtSeq({
      plane: this.args.plane,
      threadId: this.args.threadId,
      seq,
      onEvent: (event) => this.resolveBlobsOf([event]),
    })
  }

  private adopt(claimed: Claimed): void {
    this.claimedPath = claimed
    this.state = claimed.state
    this.floor = claimed.floor
    this.window = claimed.window
    this.hydrated = undefined
    this.hydrating = undefined
    this.generation += 1
    this.needsReload = false
    this.retained = undefined
    this.factValues = new Map()
    this.blobs.prune(claimed.window)
    this.loops.reset()
    for (const event of claimed.window) {
      if (isVisible(this.state.visibility, event)) {
        this.loops.add({ resolved: this.resolvedEvent(event) })
      }
    }
    if (claimed.head.seq >= this.head.seq) this.head = claimed.head
  }

  async reloadAfterEdit(): Promise<void> {
    if (!this.needsReload) return
    this.needsReload = false
    await this.claim()
    this.reloaded?.()
  }

  async resolveBlobsOf(events: readonly RecordEvent[]): Promise<void> {
    this.fetchedBytes += await fetchMissingBlobs({
      plane: this.args.plane,
      blobs: this.blobs,
      meter: this.meter,
      events,
    })
    this.retained = undefined
  }

  resolvedBlobBytes(): number {
    return this.blobs.retainedBytes()
  }

  retainedBytes(): number {
    this.retained ??= this.resolvedBlobBytes() + eventsBytes(this.window)
    return this.retained
  }

  resolvedEvent(event: RecordEvent): RecordEvent {
    if (blobRefsOf(event).length === 0) return event
    return resolveBody({ body: event, values: this.blobs.valuesOf() })
  }

  async factValue(args: { value: unknown }): Promise<unknown> {
    const { value } = args
    if (!isSeqRef(value)) return value
    if (this.factValues.has(value.ref)) return this.factValues.get(value.ref)
    const event = await this.readEventAt(value.ref)
    const resolved = event === undefined ? undefined : this.resolvedEvent(event)
    const fact = resolved?.type === 'fact-recorded' ? resolved.value : undefined
    this.factValues.set(value.ref, fact)
    return fact
  }

  currentHead(): LogHead {
    return this.head
  }

  hostState(): HostState {
    return this.state
  }

  bookkeeping(): RecordBookkeeping {
    return this.book
  }

  tail(fromSeq: number): readonly RecordEvent[] {
    if (fromSeq < this.floor - 1) throw new BelowWindowError({ fromSeq, floor: this.floor })
    return this.window.slice(firstIndexAfter({ items: this.window, seq: fromSeq }))
  }

  windowEvents(): readonly RecordEvent[] {
    return this.window
  }

  fullEvents(): Promise<readonly RecordEvent[]> {
    if (this.floor <= 1) return Promise.resolve(this.window)
    if (this.hydrated !== undefined) return Promise.resolve(this.hydrated)
    if (this.hydrating?.generation !== this.generation) {
      this.hydrating = { generation: this.generation, run: this.hydrate() }
    }
    return this.hydrating.run
  }

  private async hydrate(): Promise<readonly RecordEvent[]> {
    const generation = this.generation
    const stored = await readPagesOf({
      plane: this.args.plane,
      threadId: this.args.threadId,
      afterSeq: 0,
      visible: true,
      hiddenTypes: HOLDER_STATE_TYPES,
      onPage: (events) => this.resolveBlobsOf(events),
    })
    if (generation !== this.generation) return this.fullEvents()
    const lastSeq = stored[stored.length - 1]?.seq ?? 0
    this.hydrated = [...stored, ...this.window.filter((event) => event.seq > lastSeq)]
    this.retained = undefined
    return this.hydrated
  }

  hydratedEvents(): readonly RecordEvent[] | undefined {
    return this.floor <= 1 ? this.window : this.hydrated
  }

  visibleLoopEvents(): Event[] {
    return this.loops.handOut()
  }

  loopEventsAfter(seq: number): Event[] {
    return this.loops.after(seq)
  }

  threadId(): ThreadId {
    return this.args.threadId
  }

  loopState(): LoopState {
    return this.state.loop.state
  }

  queuedSince(): string | null {
    return queuedSinceOf(this.state.pending)
  }

  extend(args: {
    events: readonly RecordEvent[]
    head: LogHead
    resolved?: ReadonlyMap<string, unknown> | undefined
  }): void {
    for (const [hash, value] of args.resolved ?? []) this.blobs.retainLocal({ hash, value })
    for (const event of args.events) {
      if (event.seq <= this.state.atSeq) continue
      if (editsHistory(event)) this.needsReload = true
      const resolved = this.resolvedEvent(event)
      this.state = stepHostState(this.state, resolved)
      if (!isWindowMember({ visibility: this.state.visibility, event })) continue
      this.window.push(event)
      this.hydrated?.push(event)
      if (isVisible(this.state.visibility, event)) this.loops.add({ resolved })
    }
    if (args.head.seq >= this.head.seq) this.head = args.head
    this.retained = undefined
  }

  replaceHead(head: LogHead): void {
    this.head = head
  }

  committedHashAtSeq(seq: number): string | undefined {
    const event = itemAtSeq({ items: this.window, seq })
    return event === undefined ? undefined : chainHash(event)
  }
}
