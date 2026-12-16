import type { z } from 'zod'
import type { EventDraft } from '@dltech/atlas-core'
import type { AgentStatus, LifecycleMark, RuntimeSnapshot } from './lifecycle'
import type { StoredEvent } from './store'

export type RuntimeInput = { id: number; draft: EventDraft }

export type RuntimeLease = {
  readMark?(): Promise<LifecycleMark | undefined>
  mark?(mark: LifecycleMark | undefined): Promise<void>
  renew(): Promise<void>
  release(): Promise<void>
  append(args: { events: readonly StoredEvent[]; consumed: readonly number[] }): Promise<void>
  pending(): Promise<readonly RuntimeInput[]>
  discard(ids: readonly number[]): Promise<void>
}

export type EnqueueArgs = {
  threadId: string
  draft: EventDraft
  /** A producer-chosen key that makes a repeated enqueue return the first receipt. */
  idempotencyKey?: string | undefined
}

/** The optional guarantees a runtime declares it can keep. */
export type RuntimeFeatures = {
  /** `enqueue` honors `idempotencyKey` and returns the original receipt on a repeat. */
  idempotencyKey?: boolean | undefined
  /** `discover` lists threads that are ready for recovery. */
  discovery?: boolean | undefined
}

export type DiscoveryQuery = {
  /** The most threads to examine. Defaults to 50; the runtime caps it. */
  limit?: number | undefined
  /** A `next` cursor from an earlier page. The scan resumes after it. */
  after?: string | undefined
}

export type DiscoveredThread = {
  threadId: string
  status: AgentStatus
}

export type DiscoveryPage = {
  threads: readonly DiscoveredThread[]
  /** Pass back as `after` for the next page. Absent when the scan is exhausted. */
  next?: string | undefined
}

export type AgentRuntime = {
  readonly kind: string
  readonly leaseMs: number
  /** What this runtime promises beyond the base contract. */
  readonly features?: RuntimeFeatures | undefined
  inspect?(threadId: string): Promise<RuntimeSnapshot>
  /** List threads with unfinished work and no live owner in thread ID order. */
  discover?(query?: DiscoveryQuery): Promise<DiscoveryPage>
  claim(threadId: string): Promise<RuntimeLease>
  load(threadId: string): Promise<readonly unknown[]>
  enqueue(args: EnqueueArgs): Promise<number>
  close(): Promise<void>
}

export type ObservableRuntime = AgentRuntime & {
  readOutput<T>(args: {
    threadId: string
    output: z.ZodType<T>
    runId?: string | undefined
  }): Promise<T | undefined>
  status(threadId: string): Promise<AgentStatus>
  inspect(threadId: string): Promise<RuntimeSnapshot>
  discover(query?: DiscoveryQuery): Promise<DiscoveryPage>
}

export class RuntimeBusyError extends Error {
  constructor(threadId: string) {
    super(`Thread ${threadId} is already running`)
    this.name = 'RuntimeBusyError'
  }
}

export class RuntimeLeaseLostError extends Error {
  constructor(threadId: string) {
    super(`Lost the lease for thread ${threadId}`)
    this.name = 'RuntimeLeaseLostError'
  }
}

export class IdempotencyConflictError extends Error {
  readonly threadId: string
  readonly idempotencyKey: string

  constructor(threadId: string, idempotencyKey: string) {
    super(
      `Idempotency key "${idempotencyKey}" on thread ${threadId} was already used with a different payload`,
    )
    this.name = 'IdempotencyConflictError'
    this.threadId = threadId
    this.idempotencyKey = idempotencyKey
  }
}

export class RuntimeCapabilityError extends Error {
  readonly capability: string

  constructor(capability: string) {
    super(`This runtime does not support ${capability}`)
    this.name = 'RuntimeCapabilityError'
    this.capability = capability
  }
}
