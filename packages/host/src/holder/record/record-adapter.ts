import {
  chainEvents,
  projectedEvents,
  toLoopEvent,
  type Event,
  type FactRecord,
  type LoopState,
  type PluginViewFold,
  type RunId,
  type ThreadId,
} from '@dltech/atlas-core'
import type { ControlPlane } from '@dltech/atlas-control'
import type { AgentRecordPort, ModelContextPort } from '@dltech/atlas-agent'
import type { LogPort } from '@dltech/atlas-observability'

import type { RemoteCalls } from '../../calls/remote-calls'
import type { HostTimers } from '../ports'
import { AppendRetry } from './append-retry'
import { prepareBatch } from './record-batch'
import { LeaseLostError } from './lease-lost-error'
import { postedInputAtsOf, bytesOf } from './record-adapter-parts'
import { CheckpointWriter, ECheckpointReason } from './checkpoint-writer'
import { RecordCache } from './record-cache'
import { factsOfKindIn } from './record-facts'
import { type PictureStore } from './record-pictures'
import type { AttachmentCapture } from './record-captures'
import { abortErrorOf, type AppendBody } from './append-drafts'
import { RecordCorruptionError } from './append-drafts'
import { ackRecordedDaemonResults, boundDaemonDraftsOf } from './record-commit'
import { stoppedScopesOf, stopOwedDraftOf } from '../stop-debts'

export { LeaseLostError, RecordCorruptionError }
export type { AppendBody }

export { BLOB_SPILL_BYTES } from './record-batch'

const noop = (): void => undefined

const STEP_EVENT_TYPES: ReadonlySet<string> = new Set(['assistant-said', 'tool-called'])

export type AppendArgs = {
  threadId: ThreadId
  runId: RunId
  parentRunId?: RunId | undefined
  depth?: number | undefined
  drafts: readonly AppendBody[]
  signal?: AbortSignal | undefined
}

export type SessionRecordArgs = {
  plane: ControlPlane
  threadId: ThreadId
  epoch: number
  timers: HostTimers
  remoteCalls: RemoteCalls
  daemonTools: ReadonlySet<string>
  pictures?: PictureStore | undefined
  captures?: AttachmentCapture | undefined
  blobSpillBytes?: number | undefined
  preloaded?: RecordCache | undefined
  views?: readonly PluginViewFold[] | undefined
  foldVersion?: string | undefined
  windowed?: boolean | undefined
  appendRetryMs?: number | undefined
  onLeaseLost?: ((error: LeaseLostError) => void) | undefined
  onStepAppended?: (() => void) | undefined
  log?: LogPort | undefined
  nowIso(): string
}

export class SessionRecord implements AgentRecordPort, ModelContextPort {
  private readonly cache: RecordCache
  private readonly retry: AppendRetry
  private readonly writer: CheckpointWriter
  private tail: Promise<void> = Promise.resolve()
  private draining = false
  private fenced = false
  private stepped = false

  constructor(
    private readonly args: SessionRecordArgs,
    cache: RecordCache,
  ) {
    this.cache = cache
    this.retry = new AppendRetry({
      plane: args.plane,
      threadId: args.threadId,
      epoch: args.epoch,
      cache,
      daemonTools: args.daemonTools,
      remoteCalls: args.remoteCalls,
      timers: args.timers,
      ...(args.appendRetryMs === undefined ? {} : { appendRetryMs: args.appendRetryMs }),
      ...(args.log === undefined ? {} : { log: args.log }),
      isFenced: () => this.fenced,
      ...(args.onLeaseLost === undefined ? {} : { onLeaseLost: args.onLeaseLost }),
    })
    this.writer = new CheckpointWriter({
      plane: args.plane,
      threadId: args.threadId,
      epoch: args.epoch,
      foldVersion: cache.foldVersion(),
      source: cache,
      timers: args.timers,
      loadedAtSeq: cache.checkpointAtSeq(),
      ...(args.log === undefined ? {} : { log: args.log }),
    })
    cache.onReloaded(() => this.writer.request(ECheckpointReason.Edit))
  }

  static async open(args: SessionRecordArgs): Promise<SessionRecord> {
    const cache =
      args.preloaded ??
      (await RecordCache.load({
        plane: args.plane,
        threadId: args.threadId,
        log: args.log,
        views: args.views,
        foldVersion: args.foldVersion,
        windowed: args.windowed,
      }))
    void ackRecordedDaemonResults({
      cache,
      daemonTools: args.daemonTools,
      remoteCalls: args.remoteCalls,
      ...(args.log === undefined ? {} : { log: args.log }),
    })
    const record = new SessionRecord(args, cache)
    if (cache.loadedFromFold()) record.writer.request(ECheckpointReason.Claim)
    return record
  }

  get threadId(): ThreadId {
    return this.args.threadId
  }

  markDraining(): void {
    this.draining = true
    this.args.remoteCalls.releaseResize()
  }

  fence(): void {
    this.fenced = true
    this.args.remoteCalls.releaseResize()
    this.retry.wake()
  }

  eventCache(): RecordCache {
    return this.cache
  }

  async hydrate(): Promise<void> {
    await this.tail
    await this.cache.fullEvents()
  }

  checkpoint(): CheckpointWriter {
    return this.writer
  }

  async ownEvents(args: { threadId: ThreadId; afterSeq?: number | undefined }): Promise<Event[]> {
    await this.cache.loopsReady()
    if (args.afterSeq === undefined) return this.cache.visibleLoopEvents()
    return this.cache.loopEventsAfter(args.afterSeq)
  }

  async composedEvents(_args: { threadId: ThreadId }): Promise<Event[]> {
    await this.cache.loopsReady()
    return this.cache.visibleLoopEvents()
  }

  async loopState(_args: { threadId: ThreadId }): Promise<LoopState> {
    return this.cache.loopState()
  }

  queuedSince(): string | null {
    return this.cache.queuedSince()
  }

  async postedInputAts(_args: { threadId: ThreadId }): Promise<ReadonlyMap<number, string>> {
    return postedInputAtsOf(this.cache.hostState())
  }

  async read(_args: { threadId: ThreadId }): Promise<{ events: readonly Event[] }> {
    await this.cache.loopsReady()
    return { events: projectedEvents(this.cache.visibleLoopEvents()) }
  }

  async factsOfKind(args: { threadId: ThreadId; kind: string }): Promise<readonly FactRecord[]> {
    return await factsOfKindIn({ cache: this.cache, kind: args.kind })
  }

  async appendFacts(args: {
    threadId: ThreadId
    runId: RunId
    facts: readonly FactRecord[]
  }): Promise<void> {
    if (args.facts.length === 0) return
    await this.append({ threadId: args.threadId, runId: args.runId, drafts: [...args.facts] })
  }

  append(args: AppendArgs): Promise<Event[]> {
    return this.gatedAppend(args)
  }

  flush(): Promise<void> {
    return this.tail
  }

  queue<T>(work: () => Promise<T>): Promise<T> {
    const run = this.tail.then(work)
    this.tail = run.then(noop, noop)
    return run
  }

  oweStoppedTurn(args: { threadId: ThreadId; runId(): RunId }): Promise<void> {
    return this.queue(async () => {
      const scopes = stoppedScopesOf(this.cache.loopState())
      if (scopes.length === 0) return
      await this.appendSerial({ ...args, runId: args.runId(), drafts: scopes.map(stopOwedDraftOf) })
    })
  }

  private async gatedAppend(args: AppendArgs): Promise<Event[]> {
    if (!args.drafts.some((draft) => this.isDaemonDispatch(draft))) {
      return (await this.enqueue(args)) ?? []
    }
    for (;;) {
      await this.admit(args.signal)
      const drafts = await boundDaemonDraftsOf({
        drafts: args.drafts,
        daemonTools: this.args.daemonTools,
        link: this.args.remoteCalls,
      })
      const events = await this.enqueue({ ...args, drafts })
      if (events !== undefined) return events
    }
  }

  private async admit(signal: AbortSignal | undefined): Promise<void> {
    await this.args.remoteCalls.awaitResize({ signal })
    if (this.fenced) {
      throw new LeaseLostError('the holder self-fenced; no append is attempted', 'self-fenced')
    }
    if (signal?.aborted === true) throw abortErrorOf(signal)
  }

  private enqueue(args: AppendArgs): Promise<Event[] | undefined> {
    return this.queue(() => this.appendSerial(args))
  }

  private resizeHeld(): boolean {
    return this.args.remoteCalls.resizeHeld() !== undefined
  }

  private isDaemonDispatch(draft: AppendBody): boolean {
    return (
      draft.type === 'tool-dispatched' &&
      draft.detached !== true &&
      this.args.daemonTools.has(draft.name)
    )
  }

  private async appendSerial(args: AppendArgs): Promise<Event[] | undefined> {
    if (this.fenced) {
      throw new LeaseLostError('the holder self-fenced; no append is attempted', 'self-fenced')
    }
    const gated = args.drafts.some((draft) => this.isDaemonDispatch(draft))
    if (gated && this.resizeHeld()) return undefined
    const { bodies, blobs, resolved, ackDaemons } = await prepareBatch({
      drafts: args.drafts,
      runId: args.runId,
      cache: this.cache,
      args: this.args,
      draining: this.draining,
    })
    if (bodies.length === 0) return []
    if (gated && this.resizeHeld()) return undefined
    const events = chainEvents({
      threadId: args.threadId,
      runId: args.runId,
      epoch: this.args.epoch,
      bodies,
      from: this.cache.currentHead(),
      at: this.args.nowIso(),
      ...(args.parentRunId === undefined ? {} : { parentRunId: args.parentRunId }),
    })
    await this.retry.commit({
      threadId: args.threadId,
      events,
      blobs,
      resolved,
      ackDaemons,
    })
    this.writer.onCommitted({ events: events.length, bytes: bytesOf(events) })
    const first = events[0]
    if (first === undefined) return []
    const committed: Event[] = []
    for (const event of this.cache.tail(first.seq - 1)) {
      const loop = toLoopEvent({ event: this.cache.resolvedEvent(event) })
      if (loop !== undefined) committed.push(loop)
    }
    this.noteStep(committed)
    return committed
  }

  private noteStep(committed: readonly Event[]): void {
    if (this.stepped) return
    if (!committed.some((event) => STEP_EVENT_TYPES.has(event.type))) return
    this.stepped = true
    this.args.onStepAppended?.()
  }
}
