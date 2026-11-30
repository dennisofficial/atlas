import type { ReadEventsPage, ReadEventsTimings } from '@dltech/atlas-control'

export enum ERecordLoadPath {
  Cold = 'cold',
  Checkpoint = 'checkpoint',
  CheckpointOlder = 'checkpoint-older',
}

export type RecordLoadReport = {
  path: ERecordLoadPath
  events: number
  pages: number
  readMs: number
  decodeMs: number
  blobMs: number
  blobs: number
  blobBytes: number
  rebuildMs: number
  headMs: number
  foldMs: number
  checkpointAtSeq: number
  suffixEvents: number
  windowEvents: number
}

type Totals = Omit<RecordLoadReport, 'path'>

export class RecordLoadMeter {
  private readonly totals: Totals = {
    events: 0,
    pages: 0,
    readMs: 0,
    decodeMs: 0,
    blobMs: 0,
    blobs: 0,
    blobBytes: 0,
    rebuildMs: 0,
    headMs: 0,
    foldMs: 0,
    checkpointAtSeq: 0,
    suffixEvents: 0,
    windowEvents: 0,
  }

  constructor(private readonly now: () => number) {}

  fork(): RecordLoadMeter {
    return new RecordLoadMeter(this.now)
  }

  async head<T>(work: () => Promise<T>): Promise<T> {
    const startedAt = this.now()
    const value = await work()
    this.totals.headMs += this.now() - startedAt
    return value
  }

  async read(
    work: (timings: ReadEventsTimings) => Promise<ReadEventsPage>,
  ): Promise<ReadEventsPage> {
    const timings: ReadEventsTimings = { decodeMs: 0 }
    const startedAt = this.now()
    const page = await work(timings)
    const elapsed = this.now() - startedAt
    const decodeMs = Math.min(timings.decodeMs, elapsed)
    this.totals.readMs += elapsed - decodeMs
    this.totals.decodeMs += decodeMs
    this.totals.pages += 1
    this.totals.events += page.events.length
    return page
  }

  decode<T>(work: () => T[]): T[] {
    const startedAt = this.now()
    const decoded = work()
    this.totals.decodeMs += this.now() - startedAt
    this.totals.events += decoded.length
    return decoded
  }

  async blobs<T>(work: () => Promise<T>): Promise<T> {
    const startedAt = this.now()
    const value = await work()
    this.totals.blobMs += this.now() - startedAt
    return value
  }

  blobsFetched(args: { count: number; bytes: number }): void {
    this.totals.blobs += args.count
    this.totals.blobBytes += args.bytes
  }

  rebuild<T>(work: () => T): T {
    const startedAt = this.now()
    const value = work()
    this.totals.rebuildMs += this.now() - startedAt
    return value
  }

  fold<T>(work: () => T): T {
    const startedAt = this.now()
    const value = work()
    this.totals.foldMs += this.now() - startedAt
    return value
  }

  shape(args: { checkpointAtSeq: number; suffixEvents: number; windowEvents: number }): void {
    this.totals.checkpointAtSeq = args.checkpointAtSeq
    this.totals.suffixEvents = args.suffixEvents
    this.totals.windowEvents = args.windowEvents
  }

  pagesRead(): number {
    return this.totals.pages
  }

  report(path: ERecordLoadPath): RecordLoadReport {
    return {
      path,
      ...this.totals,
      readMs: Math.round(this.totals.readMs),
      decodeMs: Math.round(this.totals.decodeMs),
      blobMs: Math.round(this.totals.blobMs),
      rebuildMs: Math.round(this.totals.rebuildMs),
      headMs: Math.round(this.totals.headMs),
      foldMs: Math.round(this.totals.foldMs),
    }
  }
}
