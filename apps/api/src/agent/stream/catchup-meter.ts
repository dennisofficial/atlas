import type { ProductAnalytics } from '@dltech/atlas-observability'
import type {
  EStreamBrowser,
  EStreamCacheOutcome,
  EStreamResetReason,
  EStreamSurface,
} from '@dltech/atlas-protocol'

export enum ECatchupStart {
  Cold = 'cold',
  Warm = 'warm',
  Reset = 'reset',
  Tail = 'tail',
}

export enum ECatchupPart {
  Base = 'base',
  Events = 'events',
}

export type CatchupMeterArgs = {
  sessionId: string
  userId: string
  client: EStreamSurface
  mainThread: boolean
  start: ECatchupStart
  browser?: EStreamBrowser | undefined
  cache?: EStreamCacheOutcome | undefined
  cacheStore?: string | undefined
  hydrateMs?: number | undefined
  writeFailures?: number | undefined
  degraded?: boolean | undefined
  skippedEvents?: number | undefined
  unreadableBase?: number | undefined
  writeError?: string | undefined
  hydrateError?: string | undefined
  hadCursor: boolean
  viewKeyMatch: boolean | undefined
  startedAt: number
  now: () => number
  analytics: ProductAnalytics | undefined
}

export class CatchupMeter {
  private start: ECatchupStart
  private resetReason: EStreamResetReason | undefined
  private pages = 0
  private events = 0
  private baseBytes = 0
  private eventBytes = 0
  private behindEvents: number | undefined
  private drainWaits = 0
  private tailMissed = false
  private emitted = false

  constructor(private readonly args: CatchupMeterArgs) {
    this.start = args.start
  }

  markReset(reason: EStreamResetReason): void {
    this.start = ECatchupStart.Reset
    this.resetReason = reason
  }

  markTail(): void {
    this.start = ECatchupStart.Tail
  }

  markTailMissed(): void {
    this.tailMissed = true
  }

  noteBehind(args: { headSeq: number; cursor: number }): void {
    if (this.behindEvents !== undefined) return
    this.behindEvents = Math.max(0, args.headSeq - args.cursor)
  }

  notePage(events: number): void {
    this.pages += 1
    this.events += events
  }

  noteBytes(args: { part: ECatchupPart; bytes: number }): void {
    const bytes = Math.max(0, args.bytes)
    if (args.part === ECatchupPart.Base) this.baseBytes += bytes
    else this.eventBytes += bytes
  }

  noteDrainWait(): void {
    this.drainWaits += 1
  }

  reachedLive(): void {
    this.emit(true)
  }

  close(): void {
    this.emit(false)
  }

  private emit(reachedLive: boolean): void {
    if (this.emitted) return
    this.emitted = true
    this.args.analytics?.capture({
      userId: this.args.userId,
      event: 'session_catchup',
      properties: {
        session_id: this.args.sessionId,
        duration_ms: Math.max(0, Math.round(this.args.now() - this.args.startedAt)),
        bytes: this.baseBytes + this.eventBytes,
        base_bytes: this.baseBytes,
        event_bytes: this.eventBytes,
        events: this.events,
        pages: this.pages,
        start: this.start,
        cache: this.args.cache ?? 'unknown',
        cache_store: this.args.cacheStore ?? null,
        hydrate_ms: this.args.hydrateMs ?? null,
        cache_write_failures: this.args.writeFailures ?? 0,
        cache_degraded: this.args.degraded ?? false,
        skipped_events: this.args.skippedEvents ?? 0,
        unreadable_base: this.args.unreadableBase ?? 0,
        cache_write_error: this.args.writeError ?? null,
        hydrate_error: this.args.hydrateError ?? null,
        had_cursor: this.args.hadCursor,
        view_key_match: this.args.viewKeyMatch ?? null,
        reset_reason: this.resetReason ?? null,
        client: this.args.client,
        browser: this.args.browser ?? null,
        main_thread: this.args.mainThread,
        reached_live: reachedLive,
        behind_events: this.behindEvents ?? 0,
        drain_waits: this.drainWaits,
        tail_missed: this.tailMissed,
      },
    })
  }
}
