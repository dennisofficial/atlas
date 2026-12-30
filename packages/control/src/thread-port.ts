import type { Hash, Lease } from '@dltech/atlas-core'
import type { SessionChange } from '@dltech/atlas-protocol'

import type { TrackedPullRequestRow } from './pull-request-port'

export type SessionViewRow = {
  sessionId: string
  threadId: string
  atSeq: number
  foldKey: string | null
  state: string
}

export type ThreadRow = {
  threadId: string
  sessionId: string
  headSeq: number
  headHash: Hash
  visibility: string
}

export type ThreadWithClock = { thread: ThreadRow; now: string }

export type DigestViewRows = {
  threads: ThreadRow[]
  views: SessionViewRow[]
  leases: Lease[]
  liveSessionIds: ReadonlySet<string>
  openLinkSessionIds: ReadonlySet<string>
  queuedSince: ReadonlyMap<string, string>
  pullRequests: TrackedPullRequestRow[]
}

export type StoredEvent = {
  threadId: string
  seq: number
  id: string
  epoch: number
  type: string
  runId: string
  at: string
  prevHash: Hash
  hash: Hash
  canonical: string
}

export type ReadEventsParams = {
  threadId: string
  afterSeq: number
  throughSeq: number
  limit: number
  onlyTypes?: readonly string[] | undefined
  onlySeqs?: readonly number[] | undefined
  excludeTypes?: readonly string[] | undefined
}

export type EventCursor = Pick<StoredEvent, 'seq' | 'hash'>

export type EventSegment = {
  fromSeq: number
  throughSeq: number
  onlyTypes?: readonly string[] | undefined
}

export type ReadEventsByBytesParams = Pick<
  ReadEventsParams,
  'threadId' | 'limit' | 'onlySeqs' | 'excludeTypes'
> & { segments: readonly EventSegment[]; maxBytes: number }

export type BoundedEventRows = { rows: StoredEvent[]; stoppedEarly: boolean }

export type AppendOpening = {
  row: ThreadRow
  lease: Lease | undefined
  mainThreadId: string
  view: SessionViewRow | undefined
  at?: string | undefined
}

export type CommittedSessionView = SessionViewRow & { foldKey: string }

export type AppendCommit = {
  events: readonly StoredEvent[]
  head: {
    threadId: string
    expectedHeadSeq: number
    headSeq: number
    headHash: Hash
    visibility: string
  }
  view?: CommittedSessionView | undefined
  change: SessionChange
}

export class SeqConflictError extends Error {
  constructor() {
    super('thread sequence conflict')
    this.name = 'SeqConflictError'
  }
}

export interface ThreadTx {
  createThread(params: {
    threadId: string
    sessionId: string
    visibility: string
    at: string
  }): Promise<void>
  ensureThread(params: {
    threadId: string
    sessionId: string
    visibility: string
    at: string
  }): Promise<void>
  openAppend(threadId: string): Promise<AppendOpening | undefined>
  commitAppend(params: AppendCommit): Promise<boolean>
  lockThread(threadId: string): Promise<ThreadRow | undefined>
  readThread(threadId: string): Promise<ThreadRow | undefined>
  readThreadWithClock(threadId: string): Promise<ThreadWithClock | undefined>
  readThreads(threadIds: readonly string[]): Promise<ThreadRow[]>
  writeThreadHead(params: {
    threadId: string
    expectedHeadSeq: number
    headSeq: number
    headHash: Hash
    visibility: string
  }): Promise<boolean>
  insertEvents(rows: readonly StoredEvent[]): Promise<void>
  readEvents(params: ReadEventsParams): Promise<StoredEvent[]>
  readEventCursor(params: { threadId: string; seq: number }): Promise<EventCursor | undefined>
  /** Seqs of tool-call events whose call has no result or denial through `throughSeq`. */
  readOpenCallSeqs(params: { threadId: string; throughSeq: number }): Promise<number[]>
  /** One page across every segment, in seq order; segments must not overlap. */
  readEventsByBytes?(params: ReadEventsByBytesParams): Promise<BoundedEventRows>
  readSessionView(sessionId: string): Promise<SessionViewRow | undefined>
  readSessionViews(sessionIds: readonly string[]): Promise<SessionViewRow[]>
  readDigestViews(params: {
    sessionIds: readonly string[]
    threadIds: readonly string[]
  }): Promise<DigestViewRows>
  writeSessionView(row: SessionViewRow): Promise<void>
  queuedThreadIds(params: { sessionId: string }): Promise<string[]>
}
