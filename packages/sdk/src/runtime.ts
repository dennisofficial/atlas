import type { EventDraft } from '@dltech/atlas-core'
import type { StoredEvent } from './store'
import type { AgentStatus, LifecycleMark, RuntimeSnapshot } from './lifecycle'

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

export type AgentRuntime = {
  readonly kind: string
  readonly leaseMs: number
  inspect?(threadId: string): Promise<RuntimeSnapshot>
  claim(threadId: string): Promise<RuntimeLease>
  load(threadId: string): Promise<readonly unknown[]>
  enqueue(args: { threadId: string; draft: EventDraft }): Promise<number>
  close(): Promise<void>
}

export type ObservableRuntime = AgentRuntime & {
  status(threadId: string): Promise<AgentStatus>
  inspect(threadId: string): Promise<RuntimeSnapshot>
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
