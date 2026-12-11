import {
  eventBodySchema,
  eventEnvelopeSchema,
  loopStateOf,
  rowsOwnedBy,
  toEventId,
  type Event,
  type EventDraft,
  type FactRecord,
  type IdPort,
  type ThreadId,
} from '@dltech/atlas-core'

import { AgentRecordPort, ModelContextPort } from '@dltech/atlas-agent'

import type { EventStore } from './store'

const parseEvent = (row: unknown): Event | undefined => {
  const envelope = eventEnvelopeSchema.safeParse(row)
  const body = eventBodySchema.safeParse(row)
  if (!envelope.success || !body.success) return undefined
  return { ...envelope.data, ...body.data }
}

export type SdkRecordArgs = {
  ids: IdPort
  store: EventStore
  onEvents?: ((events: readonly Event[]) => void) | undefined
}

export class SdkRecord extends AgentRecordPort implements ModelContextPort {
  private readonly byThread = new Map<ThreadId, Event[]>()
  private readonly factsByThread = new Map<ThreadId, FactRecord[]>()
  private readonly hydrated = new Map<ThreadId, Promise<void>>()
  private readonly args: SdkRecordArgs
  private skipped = 0

  constructor(args: SdkRecordArgs) {
    super()
    this.args = args
  }

  skippedRows(): number {
    return this.skipped
  }

  eventsOf(threadId: ThreadId): readonly Event[] {
    return this.byThread.get(threadId) ?? []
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
    const events: Event[] = []
    for (const row of rows) {
      const parsed = parseEvent(row)
      if (parsed === undefined) {
        this.skipped += 1
        continue
      }
      events.push(parsed)
    }
    this.byThread.set(threadId, events)
  }

  append: AgentRecordPort['append'] = async ({
    threadId,
    runId,
    parentRunId,
    depth,
    drafts,
    signal,
  }) => {
    await this.ensureHydrated(threadId)
    signal?.throwIfAborted()
    const log = this.byThread.get(threadId) ?? []
    const at = new Date().toISOString()
    const stamped = drafts.map(
      (draft: EventDraft, index: number): Event => ({
        ...draft,
        id: toEventId(String(this.args.ids.nextEventId())),
        seq: log.length + 1 + index,
        threadId,
        runId,
        ...(parentRunId === undefined ? {} : { parentRunId }),
        depth: depth ?? 0,
        at,
      }),
    )
    this.byThread.set(threadId, [...log, ...stamped])
    await this.args.store.append({ threadId, events: stamped })
    this.args.onEvents?.(stamped)
    return stamped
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
