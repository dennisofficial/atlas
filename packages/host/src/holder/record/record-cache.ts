import {
  HOLDER_STATE_TYPES,
  editsHistory,
  foldKeyOf,
  initialHostState,
  isVisible,
  queuedSinceOf,
  resolveBody,
  blobRefsOf,
  stepHostStateWith,
  type Event,
  type HostState,
  type LogHead,
  type LoopState,
  type PluginViewFold,
  type RecordEvent,
  type ThreadId,
} from '@dltech/atlas-core'
import type { ControlPlane } from '@dltech/atlas-control'
import type { LogPort } from '@dltech/atlas-observability'

import { eventsBytes } from './record-cache-parts'
import {
  CLAIM_PAGE_BYTES,
  CLAIM_PAGE_EVENTS,
  claimRecord,
  isWindowMember,
  type Claimed,
} from './record-claim'
import { RecordBlobs, fetchMissingBlobs } from './record-blobs'
import { RecordBookkeeping } from './record-bookkeeping'
import { RecordLoadMeter, type RecordLoadReport } from './record-load-meter'
import { readEventAtSeq, readPagesOf } from './record-pages'
import { FactValues, resolveStateRefs } from './record-refs'
import { RecordWindow } from './record-window'

const NO_VIEWS: readonly PluginViewFold[] = []

let keyWithoutViews: string | undefined

const foldVersionOfArgs = (args: {
  foldVersion?: string | undefined
  views?: readonly PluginViewFold[] | undefined
}): string => {
  if (args.foldVersion !== undefined) return args.foldVersion
  if (args.views === undefined || args.views.length === 0) {
    keyWithoutViews ??= foldKeyOf({ views: NO_VIEWS })
    return keyWithoutViews
  }
  return foldKeyOf({ views: args.views })
}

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
  private hydrated: RecordEvent[] | undefined = undefined
  private hydrating: { generation: number; run: Promise<readonly RecordEvent[]> } | undefined
  private generation = 0
  private needsReload = false
  private readonly book = new RecordBookkeeping(() => this.state.book)
  private blobs = new RecordBlobs()
  private meter = new RecordLoadMeter(() => 0)
  private fetchedBytes = 0
  private head: LogHead = { seq: 0, hash: '' as LogHead['hash'] }
  private claimedPath: Claimed | undefined
  private factValues = new FactValues()
  private reloaded: (() => void) | undefined
  private contextRead: RecordLoadReport | undefined
  private log: LogPort | undefined
  private clock: () => number = () => performance.now()

  private readonly foldKey: string

  constructor(private readonly args: RecordCacheArgs) {
    this.state = { ...initialHostState, threadId: args.threadId }
    this.foldKey = foldVersionOfArgs(args)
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
    if (cache.fetchedBytes > 0) {
      args.log?.info({
        source: 'holder.record',
        message: 'resolved blob values into the record cache',
        data: { blobs: cache.blobs.size(), bytes: cache.fetchedBytes },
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
      load: (seq) => this.readEventAt(seq),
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
    const read = this.contextRead
    this.log?.info({
      source: 'holder.record',
      message: 'loaded the model context',
      data: {
        loadMs: Math.round(laps.loadMs),
        prependMs: Math.round(laps.prependMs),
        ...(read === undefined
          ? {}
          : {
              events: read.events,
              pages: read.pages,
              readMs: read.readMs,
              decodeMs: read.decodeMs,
              blobMs: read.blobMs,
              blobs: read.blobs,
              blobBytes: read.blobBytes,
            }),
      },
    })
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
    this.hydrated = undefined
    this.hydrating = undefined
    this.generation += 1
    this.factValues = new FactValues()
    this.blobs.prune(claimed.window)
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

  async resolveBlobsOf(events: readonly RecordEvent[], meter?: RecordLoadMeter): Promise<void> {
    this.fetchedBytes += await fetchMissingBlobs({
      plane: this.args.plane,
      blobs: this.blobs,
      meter: meter ?? this.meter,
      events,
    })
  }

  resolvedBlobBytes(): number {
    return this.blobs.retainedBytes()
  }

  retainedBytes(): number {
    return this.resolvedBlobBytes() + eventsBytes(this.window.loadedEvents())
  }

  resolvedEvent(event: RecordEvent): RecordEvent {
    if (blobRefsOf(event).length === 0) return event
    return resolveBody({ body: event, values: this.blobs.valuesOf() })
  }

  factValue(args: { value: unknown }): Promise<unknown> {
    return this.factValues.valueOf({
      value: args.value,
      load: async (seq) => {
        const event = await this.readEventAt(seq)
        return event === undefined ? undefined : this.resolvedEvent(event)
      },
    })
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

  async fullEvents(): Promise<readonly RecordEvent[]> {
    await this.window.ready()
    if (this.window.floorSeq() <= 1) return this.window.all()
    if (this.hydrated !== undefined) return this.hydrated
    if (this.hydrating?.generation !== this.generation) {
      this.hydrating = { generation: this.generation, run: this.hydrate() }
    }
    return await this.hydrating.run
  }

  private async hydrate(): Promise<readonly RecordEvent[]> {
    const generation = this.generation
    const floor = this.window.floorSeq()
    const below = await readPagesOf({
      plane: this.args.plane,
      threadId: this.args.threadId,
      afterSeq: 0,
      visible: true,
      hiddenTypes: HOLDER_STATE_TYPES,
      pageSize: CLAIM_PAGE_EVENTS,
      maxPageBytes: CLAIM_PAGE_BYTES,
      throughSeq: floor - 1,
      yieldBetween: true,
      onPage: (events) => this.resolveBlobsOf(events),
    })
    if (generation !== this.generation) return this.fullEvents()
    this.hydrated = [...below, ...this.window.loadedEvents()]
    return this.hydrated
  }

  hydratedEvents(): readonly RecordEvent[] | undefined {
    if (!this.window.isLoaded()) return undefined
    return this.window.floorSeq() <= 1 ? this.window.all() : this.hydrated
  }

  visibleLoopEvents(): Event[] {
    return this.window.loopEvents()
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
    for (const [hash, value] of args.resolved ?? []) this.blobs.retainLocal({ hash, value })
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
      this.hydrated?.push(event)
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
