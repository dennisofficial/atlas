import {
  editsHistory,
  initialHostState,
  isVisible,
  queuedSinceOf,
  stepHostStateWith,
  type Event,
  type HostState,
  type LogHead,
  type LoopState,
  type PluginViewFold,
  type RecordEvent,
  type ThreadId,
  visibleEvents,
} from '@dltech/atlas-core'
import type { ControlPlane } from '@dltech/atlas-control'
import type { LogPort } from '@dltech/atlas-observability'

import { NO_VIEWS, contextLoadedData, eventsBytes, foldVersionOfArgs } from './record-cache-parts'
import { claimRecord, isWindowMember, type Claimed } from './record-claim'
import { RecordBookkeeping } from './record-bookkeeping'
import { RecordHydration } from './record-hydration'
import { RecordLoadMeter, type RecordLoadReport } from './record-load-meter'
import { resolveStateRefs } from './record-refs'
import { RecordValues } from './record-values'
import { RecordWindow } from './record-window'

export type RecordCacheArgs = {
  plane: ControlPlane
  threadId: ThreadId
  views?: readonly PluginViewFold[] | undefined
  foldVersion?: string | undefined
  windowed?: boolean | undefined
  onRestoreResults?: ((events: readonly RecordEvent[]) => void) | undefined
}

export class RecordCache {
  private state: HostState
  private readonly window = new RecordWindow()
  private readonly hydration: RecordHydration
  private needsReload = false
  private readonly book = new RecordBookkeeping(() => this.state.book)
  private readonly values: RecordValues
  private meter = new RecordLoadMeter(() => 0)
  private head: LogHead = { seq: 0, hash: '' as LogHead['hash'] }
  private claimedPath: Claimed | undefined
  private reloaded: (() => void) | undefined
  private contextRead: RecordLoadReport | undefined
  private log: LogPort | undefined
  private clock: () => number = () => performance.now()

  private readonly foldKey: string

  constructor(private readonly args: RecordCacheArgs) {
    this.state = { ...initialHostState, threadId: args.threadId }
    this.foldKey = foldVersionOfArgs(args)
    this.values = new RecordValues({
      plane: args.plane,
      threadId: args.threadId,
      meter: () => this.meter,
    })
    this.hydration = new RecordHydration({
      plane: args.plane,
      threadId: args.threadId,
      window: this.window,
      resolveBlobsOf: (events) => this.resolveBlobsOf(events),
    })
  }

  foldVersion(): string {
    return this.foldKey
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
    cache.log = args.log
    cache.clock = args.now ?? (() => performance.now())
    await cache.claim({ lazyBase: true })
    const fetched = cache.values.fetchedBlobs()
    if (fetched.bytes > 0) {
      args.log?.info({
        source: 'holder.record',
        message: 'resolved blob values into the record cache',
        data: fetched,
      })
    }
    const report = meter.report((cache.claimedPath as Claimed).path)
    args.log?.info({ source: 'holder.record', message: 'claimed the record', data: { ...report } })
    return { cache, report }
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

  ready(): Promise<void> {
    return this.window.ready()
  }

  loopsReady(): Promise<void> {
    return this.window.loopsReady()
  }

  whenLoaded(): Promise<void> {
    return this.window.whenLoaded()
  }

  private async claim(args: { lazyBase: boolean }): Promise<void> {
    const claimed = await claimRecord({
      plane: this.args.plane,
      threadId: this.args.threadId,
      foldVersion: this.foldKey,
      views: this.args.views ?? NO_VIEWS,
      windowed: this.args.windowed ?? true,
      prefetchContext: args.lazyBase,
      onRestoreResults: this.claimedPath === undefined ? this.args.onRestoreResults : undefined,
      meter: this.meter,
      onContextRead: (report) => {
        this.contextRead = report
      },
      resolveBlobsOf: (events, meter) => this.resolveBlobsOf(events, meter),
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
      load: (seq) => this.values.readEventAt(seq),
      resolved: (event) => this.resolvedEvent(event),
    })
    const { loadBase, loadContext } = claimed
    this.meter.rebuild(() => this.adopt({ ...claimed, state }))
    const base = args.lazyBase || loadBase === undefined ? undefined : await loadBase()
    const resolved = (event: RecordEvent) => this.resolvedEvent(event)
    if (base !== undefined) this.window.settle({ base, visibility: state.visibility, resolved })
    else if (loadBase !== undefined) {
      this.window.loadLater({
        load: loadBase,
        loadContext,
        now: this.clock,
        onContextLoaded: (laps) => this.reportContextLoaded(laps),
        visibility: () => this.state.visibility,
        resolved,
      })
    }
  }

  private reportContextLoaded(laps: { loadMs: number; prependMs: number }): void {
    this.log?.info({
      source: 'holder.record',
      message: 'loaded the model context',
      data: contextLoadedData({ laps, read: this.contextRead }),
    })
  }

  private adopt(claimed: Claimed): void {
    this.claimedPath = claimed
    this.state = claimed.state
    this.hydration.reset()
    this.values.adopt(claimed.window)
    this.window.reset({
      events: claimed.window,
      floor: claimed.floor,
      ceiling: claimed.state.atSeq,
      pendingBase: claimed.loadBase !== undefined,
      visibility: claimed.state.visibility,
      resolved: (event) => this.resolvedEvent(event),
    })
    if (claimed.head.seq >= this.head.seq) this.head = claimed.head
  }

  async reloadAfterEdit(): Promise<void> {
    if (!this.needsReload) return
    this.needsReload = false
    await this.claim({ lazyBase: false })
    this.reloaded?.()
  }

  resolveBlobsOf(events: readonly RecordEvent[], meter?: RecordLoadMeter): Promise<void> {
    return this.values.resolveBlobsOf(events, meter)
  }

  resolvedBlobBytes(): number {
    return this.values.retainedBytes()
  }

  retainedBytes(): number {
    return this.resolvedBlobBytes() + eventsBytes(this.window.loadedEvents())
  }

  resolvedEvent(event: RecordEvent): RecordEvent {
    return this.values.resolvedEvent(event)
  }

  factValue(args: { value: unknown }): Promise<unknown> {
    return this.values.factValue(args)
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
    return this.window.tail(fromSeq)
  }

  windowEvents(): readonly RecordEvent[] {
    return this.window.all()
  }

  loadedEvents(): readonly RecordEvent[] {
    return this.window.loadedEvents()
  }

  fullEvents(): Promise<readonly RecordEvent[]> {
    return this.hydration.full()
  }

  hydratedEvents(): readonly RecordEvent[] | undefined {
    return this.hydration.loaded()
  }

  visibleLoopEvents(): Event[] {
    return this.window.loopEvents()
  }

  visibleRecords(): RecordEvent[] {
    return visibleEvents(this.window.all())
  }

  loopEventsAfter(seq: number): Event[] {
    return this.window.loopEventsAfter(seq)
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
    if (args.resolved !== undefined) this.values.retainLocal(args.resolved)
    for (const event of args.events) {
      if (event.seq <= this.state.atSeq) continue
      if (editsHistory(event)) this.needsReload = true
      const resolved = this.resolvedEvent(event)
      this.state = stepHostStateWith({
        state: this.state,
        event: resolved,
        views: this.args.views ?? NO_VIEWS,
      })
      if (!isWindowMember({ visibility: this.state.visibility, event })) continue
      this.window.push({ event, resolved, visible: isVisible(this.state.visibility, event) })
      this.hydration.push(event)
    }
    if (args.head.seq >= this.head.seq) this.head = args.head
  }

  replaceHead(head: LogHead): void {
    this.head = head
  }

  committedHashAtSeq(seq: number): string | undefined {
    return this.window.hashAt(seq)
  }
}
