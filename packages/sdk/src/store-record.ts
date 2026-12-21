import {
  eventBodySchema,
  eventEnvelopeSchema,
  GENESIS_HASH,
  chainHash,
  loopStateOf,
  rowsOwnedBy,
  stampEvent,
  toEventId,
  type Event,
  type EventBody,
  type EventDraft,
  type EventEnvelope,
  type FactRecord,
  type IdPort,
  type PluginEventBody,
  type RecordEvent,
  type RunId,
  type ThreadId,
} from '@dltech/atlas-core'
import type { z } from 'zod'

import { AgentRecordPort, ModelContextPort } from '@dltech/atlas-agent'

import { SdkEventNotDeclaredError } from './errors'
import { noRedaction, type Redact } from './redact'
import { redactedDrafts } from './redact-drafts'
import type { RuntimeLease } from './runtime'
import type { EventStore, StoredEvent } from './store'

const seqOf = (row: unknown): number | undefined => {
  if (typeof row !== 'object' || row === null) return undefined
  const seq = (row as { seq?: unknown }).seq
  return typeof seq === 'number' ? seq : undefined
}

const envelopeOf = (row: unknown): EventEnvelope | undefined => {
  const parsed = eventEnvelopeSchema.safeParse(row)
  return parsed.success ? parsed.data : undefined
}

const typeOf = (draft: unknown): string => {
  if (typeof draft === 'object' && draft !== null && 'type' in draft) {
    const type = (draft as { type?: unknown }).type
    if (typeof type === 'string') return type
  }
  return 'unknown'
}

export const coreEventsOf = (rows: readonly unknown[]): Event[] => {
  const events: Event[] = []
  for (const row of rows) {
    const envelope = envelopeOf(row)
    const body = eventBodySchema.safeParse(row)
    if (envelope === undefined || !body.success) continue
    events.push(stampEvent({ draft: body.data, envelope }))
  }
  return events
}

export type SdkRecordArgs = {
  ids: IdPort
  store: EventStore
  bodySchema: z.ZodType<EventBody | PluginEventBody>
  /** The full record schema, so the persisted `prevHash` matches the chain a reader rebuilds. */
  recordSchema?: z.ZodType<RecordEvent> | undefined
  onEvents?: ((events: readonly Event[]) => void) | undefined
  redact?: Redact | undefined
}

export class SdkRecord extends AgentRecordPort implements ModelContextPort {
  private readonly rowsByThread = new Map<ThreadId, unknown[]>()
  private readonly highWater = new Map<ThreadId, number>()
  private readonly factsByThread = new Map<ThreadId, FactRecord[]>()
  private readonly hydrated = new Map<ThreadId, Promise<void>>()
  private readonly chains = new Map<ThreadId, Promise<unknown>>()
  private readonly lastHash = new Map<ThreadId, string>()
  private readonly args: SdkRecordArgs
  private skipped = 0
  private lease: RuntimeLease | undefined

  bind(args: { threadId: ThreadId; lease: RuntimeLease | undefined }): void {
    this.lease = args.lease
    this.hydrated.delete(args.threadId)
  }

  constructor(args: SdkRecordArgs) {
    super()
    this.args = args
  }

  skippedRows(): number {
    return this.skipped
  }

  eventsOf(threadId: ThreadId): readonly Event[] {
    return coreEventsOf(this.rawRowsOf(threadId))
  }

  rawRowsOf(threadId: ThreadId): readonly unknown[] {
    return this.rowsByThread.get(threadId) ?? []
  }

  async rows(threadId: ThreadId): Promise<readonly unknown[]> {
    await this.ensureHydrated(threadId)
    return this.rawRowsOf(threadId)
  }

  private factsOf(threadId: ThreadId): readonly FactRecord[] {
    return this.factsByThread.get(threadId) ?? []
  }

  private ensureHydrated(threadId: ThreadId): Promise<void> {
    const existing = this.hydrated.get(threadId)
    if (existing !== undefined) return existing
    const loading = this.hydrate(threadId)
    this.hydrated.set(threadId, loading)
    return loading
  }

  private async hydrate(threadId: ThreadId): Promise<void> {
    const rows = await this.args.store.load(threadId)
    const kept: unknown[] = []
    let high = 0
    for (const row of rows) {
      const seq = seqOf(row)
      if (seq !== undefined && seq > high) high = seq
      if (envelopeOf(row) === undefined || !this.args.bodySchema.safeParse(row).success) {
        this.skipped += 1
        continue
      }
      kept.push(row)
    }
    this.rowsByThread.set(threadId, kept)
    this.highWater.set(threadId, high)
    let prevHash: string = GENESIS_HASH
    for (const row of kept) {
      const candidate = { ...(row as object), epoch: 0, prevHash }
      const parsed = this.args.recordSchema?.safeParse(candidate)
      prevHash = chainHash((parsed?.success === true ? parsed.data : candidate) as never)
    }
    this.lastHash.set(threadId, prevHash)
  }

  private serialize<T>(threadId: ThreadId, run: () => Promise<T>): Promise<T> {
    const previous = this.chains.get(threadId) ?? Promise.resolve()
    const next = previous.then(run, run)
    this.chains.set(
      threadId,
      next.then(
        () => undefined,
        () => undefined,
      ),
    )
    return next
  }

  private envelopesFor(args: {
    threadId: ThreadId
    runId: RunId
    parentRunId?: RunId | undefined
    depth?: number | undefined
    count: number
  }): EventEnvelope[] {
    const base = this.highWater.get(args.threadId) ?? 0
    const at = new Date().toISOString()
    const envelopes: EventEnvelope[] = []
    for (let index = 0; index < args.count; index += 1) {
      envelopes.push({
        id: toEventId(String(this.args.ids.nextEventId())),
        seq: base + 1 + index,
        threadId: args.threadId,
        runId: args.runId,
        ...(args.parentRunId === undefined ? {} : { parentRunId: args.parentRunId }),
        depth: args.depth ?? 0,
        at,
      })
    }
    return envelopes
  }

  private async commit(args: {
    threadId: ThreadId
    rows: readonly StoredEvent[]
    nextSeq: number
    consumedInboxIds?: readonly number[] | undefined
  }): Promise<void> {
    if (this.lease) {
      const consumed = args.consumedInboxIds ?? []
      await this.lease.append({ events: args.rows, consumed })
    } else {
      await this.args.store.append({ threadId: args.threadId, events: args.rows })
    }
    const previousRows = this.rowsByThread.get(args.threadId) ?? []
    this.rowsByThread.set(args.threadId, [...previousRows, ...args.rows])
    this.highWater.set(args.threadId, args.nextSeq)
  }

  append: AgentRecordPort['append'] = async (args) =>
    this.serialize(args.threadId, () => this.writeDrafts(args))

  private chained(
    threadId: ThreadId,
    rows: readonly StoredEvent[],
  ): { rows: StoredEvent[]; hash: string } {
    let prevHash = this.lastHash.get(threadId) ?? GENESIS_HASH
    const chained = rows.map((row) => {
      const next = { ...row, epoch: 0, prevHash }
      const parsed = this.args.recordSchema?.safeParse(next)
      prevHash = chainHash((parsed?.success === true ? parsed.data : next) as never)
      return next
    })
    return { rows: chained, hash: prevHash }
  }

  private async writeDrafts(args: {
    threadId: ThreadId
    runId: RunId
    parentRunId?: RunId | undefined
    depth?: number | undefined
    drafts: readonly EventDraft[]
    consumedInboxIds?: readonly number[]
    signal?: AbortSignal | undefined
  }): Promise<Event[]> {
    await this.ensureHydrated(args.threadId)
    args.signal?.throwIfAborted()
    const drafts = redactedDrafts({
      drafts: args.drafts,
      redact: this.args.redact,
      keepToolInput: true,
    })
    const envelopes = this.envelopesFor({ ...args, count: drafts.length })
    const stamped: Event[] = []
    for (let index = 0; index < drafts.length; index += 1) {
      const draft = drafts[index]
      const envelope = envelopes[index]
      if (draft === undefined || envelope === undefined) continue
      stamped.push(stampEvent({ draft, envelope }))
    }
    const base = this.highWater.get(args.threadId) ?? 0
    const chain = this.chained(args.threadId, stamped)
    await this.commit({
      threadId: args.threadId,
      rows: chain.rows,
      consumedInboxIds: args.consumedInboxIds,
      nextSeq: base + stamped.length,
    })
    this.lastHash.set(args.threadId, chain.hash)
    this.args.onEvents?.(stamped)
    return stamped
  }

  appendBodies = async (args: {
    threadId: ThreadId
    runId: RunId
    drafts: readonly unknown[]
  }): Promise<void> => this.serialize(args.threadId, () => this.writeBodies(args))

  private async writeBodies(args: {
    threadId: ThreadId
    runId: RunId
    drafts: readonly unknown[]
  }): Promise<void> {
    await this.ensureHydrated(args.threadId)
    const redact = this.args.redact ?? noRedaction
    const bodies: (EventBody | PluginEventBody)[] = args.drafts.map((draft) => {
      const parsed = this.args.bodySchema.safeParse(draft)
      if (!parsed.success) throw new SdkEventNotDeclaredError(typeOf(draft))
      const core = eventBodySchema.safeParse(parsed.data)
      if (!core.success || redact === noRedaction) return parsed.data
      return redactedDrafts({ drafts: [core.data], redact, keepToolInput: true })[0] ?? parsed.data
    })
    const envelopes = this.envelopesFor({
      threadId: args.threadId,
      runId: args.runId,
      count: bodies.length,
    })
    const rows: StoredEvent[] = []
    const core: Event[] = []
    for (let index = 0; index < bodies.length; index += 1) {
      const body = bodies[index]
      const envelope = envelopes[index]
      if (body === undefined || envelope === undefined) continue
      rows.push({ ...body, ...envelope })
      const coreBody = eventBodySchema.safeParse(body)
      if (coreBody.success) core.push(stampEvent({ draft: coreBody.data, envelope }))
    }
    const base = this.highWater.get(args.threadId) ?? 0
    const chain = this.chained(args.threadId, rows)
    await this.commit({
      threadId: args.threadId,
      rows: chain.rows,
      nextSeq: base + rows.length,
    })
    this.lastHash.set(args.threadId, chain.hash)
    if (core.length > 0) this.args.onEvents?.(core)
  }

  ownEvents: AgentRecordPort['ownEvents'] = async ({ threadId, afterSeq }) => {
    await this.ensureHydrated(threadId)
    return this.eventsOf(threadId).filter((event) => event.seq > (afterSeq ?? 0))
  }

  composedEvents: AgentRecordPort['composedEvents'] = async ({ threadId }) => {
    await this.ensureHydrated(threadId)
    return [...this.eventsOf(threadId)]
  }

  read: ModelContextPort['read'] = async ({ threadId }) => {
    await this.ensureHydrated(threadId)
    return { events: [...this.eventsOf(threadId)] }
  }

  override factsOfKind: AgentRecordPort['factsOfKind'] = async ({ threadId, kind }) =>
    this.factsOf(threadId).filter((fact) => fact.kind === kind)

  override appendFacts: AgentRecordPort['appendFacts'] = async ({ threadId, facts }) => {
    this.factsByThread.set(threadId, [...this.factsOf(threadId), ...facts])
  }

  loopState: AgentRecordPort['loopState'] = async ({ threadId }) => {
    await this.ensureHydrated(threadId)
    return loopStateOf({ events: rowsOwnedBy({ events: this.eventsOf(threadId), threadId }) })
  }
}
