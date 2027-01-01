import type { InboxEntry, JsonValue, Lease, ThreadId } from '@dltech/atlas-core'
import type { SessionChange } from '@dltech/atlas-protocol'

import type { BacklogTx } from './backlog-port'
import type { CheckpointRead, CheckpointTx, ReadCheckpointsParams } from './checkpoint-port'
import type { ContentTx } from './content-port'
import type { FactoryTx } from './factory-port'
import type { McpTaskTx } from './mcp-task-port'
import type { PullRequestTx } from './pull-request-port'
import type {
  AdvanceRoutineParams,
  InsertRoutineRunParams,
  ListDueRoutinesParams,
  ListRoutineRunsParams,
  ListRoutinesParams,
  ReadRoutineForUserParams,
  RoutineRow,
  RoutineRunRow,
} from './routine-rows'
import type { RoutineKpiTx } from './routine-kpi-port'
import type { SessionTx } from './session-port'
import type { SubscriptionTx } from './subscription-port'
import type {
  ControlTerminalRow,
  CreateTerminalParams,
  EndTerminalParams,
  TerminalEndedReason,
} from './terminal-rows'
import type { ThreadTx } from './thread-port'

export * from './checkpoint-port'
export * from './content-port'
export * from './factory-port'
export * from './pull-request-port'
export * from './routine-kpi-port'
export * from './session-port'
export * from './subscription-port'
export * from './thread-port'

export type {
  ControlTerminalRow,
  CreateTerminalParams,
  EndTerminalParams,
  TerminalEndedReason,
  TerminalState,
} from './terminal-rows'

export type {
  ControlDigestPullRequest,
  ControlDigestView,
  ControlSessionDigest,
  ControlSessionRow,
  PrChecks,
  SessionBucketCountParams,
  SessionBucketCounts,
  SessionDigestRow,
  SessionListParams,
  SessionModelRow,
  SessionPageCursor,
  SessionTurnEnding,
} from './session-rows'

export type {
  AdvanceRoutineParams,
  InsertRoutineRunParams,
  ListDueRoutinesParams,
  ListRoutineRunsParams,
  ListRoutinesParams,
  ReadRoutineForUserParams,
  RoutineRow,
  RoutineRunOutcome,
  RoutineRunRow,
} from './routine-rows'

export type ClaimedBatch = { leases: Lease[]; nextRetryAt: string | null }

export type EffectReceiptKey = { threadId: string; stepKey: string }

export type EffectReceiptClaim = { kind: 'claimed' } | { kind: 'replayed'; result: JsonValue }

export interface ControlTx
  extends SessionTx,
    ThreadTx,
    ContentTx,
    CheckpointTx,
    PullRequestTx,
    SubscriptionTx,
    McpTaskTx,
    BacklogTx,
    RoutineKpiTx,
    FactoryTx {
  readLease(sessionId: string): Promise<Lease | undefined>
  readLeases(sessionIds: readonly string[]): Promise<Lease[]>
  leasesHeldBy(params: { hostId: number; limit: number }): Promise<Lease[]>
  lockLease(sessionId: string): Promise<Lease | undefined>
  shareLease(sessionId: string): Promise<Lease | undefined>
  writeLease(params: { lease: Lease; expectedEpoch: number }): Promise<boolean>
  claimNeeding(params: { hostId: number; now: string; limit: number }): Promise<ClaimedBatch>
  allocateInboxId(sessionId: string): Promise<number>
  insertInboxEntry(entry: InboxEntry): Promise<void>
  readInboxEntry(params: { sessionId: string; inboxId: number }): Promise<InboxEntry | undefined>
  markInboxConsumed(params: { sessionId: string; inboxId: number; seq: number }): Promise<boolean>
  deleteInboxEntry(params: { sessionId: string; inboxId: number }): Promise<boolean>
  readInboxEntries(params: {
    sessionId: string
    afterId: number
    limit: number
    excludeKind?: string | undefined
    forThread: ThreadId | null
  }): Promise<InboxEntry[]>
  recentInboxEntries(params: {
    sessionId: string
    limit: number
    forThread: ThreadId | null
  }): Promise<InboxEntry[]>
  firstUnconsumedMessages(params: { sessionIds: readonly string[] }): Promise<InboxEntry[]>
  notifyWake(sessionId: string): Promise<void>
  announce(change: SessionChange): Promise<void>
  announceAll(changes: readonly SessionChange[]): Promise<void>
  hostPresent(hostId: number): Promise<boolean>
  hostsPresent(hostIds: readonly number[]): Promise<ReadonlySet<number>>
  lockRoutine(routineId: string): Promise<RoutineRow | undefined>
  readRoutine(routineId: string): Promise<RoutineRow | undefined>
  advanceRoutine(params: AdvanceRoutineParams): Promise<boolean>
  insertRoutineRun(params: InsertRoutineRunParams): Promise<void>
  insertRoutine(row: RoutineRow): Promise<void>
  updateRoutine(row: RoutineRow): Promise<void>
  deleteRoutine(routineId: string): Promise<void>
  claimEffectReceipt(params: EffectReceiptKey): Promise<EffectReceiptClaim>
  readEffectReceipt(params: EffectReceiptKey): Promise<JsonValue | undefined>
  completeEffectReceipt(params: EffectReceiptKey & { result: JsonValue }): Promise<void>
}

export abstract class ControlStorePort {
  abstract transact<T>(work: (tx: ControlTx) => Promise<T>): Promise<T>
  abstract readCheckpoints(params: ReadCheckpointsParams): Promise<CheckpointRead | undefined>
  abstract listTerminals(params: { sessionId: string }): Promise<ControlTerminalRow[]>
  abstract readTerminal(params: {
    sessionId: string
    terminalId: string
  }): Promise<ControlTerminalRow | undefined>
  abstract createTerminal(params: CreateTerminalParams): Promise<ControlTerminalRow | undefined>
  abstract renameTerminal(params: {
    sessionId: string
    terminalId: string
    name: string
  }): Promise<ControlTerminalRow | undefined>
  abstract markTerminalOpen(params: { sessionId: string; terminalId: string }): Promise<void>
  abstract endTerminal(params: EndTerminalParams): Promise<ControlTerminalRow | undefined>
  abstract endTerminals(params: { sessionId: string; reason: TerminalEndedReason }): Promise<number>
  abstract deleteTerminal(params: { sessionId: string; terminalId: string }): Promise<void>
  abstract listDueRoutines(params: ListDueRoutinesParams): Promise<RoutineRow[]>
  abstract listRoutines(params: ListRoutinesParams): Promise<RoutineRow[]>
  abstract readRoutineForUser(params: ReadRoutineForUserParams): Promise<RoutineRow | undefined>
  abstract listRoutineRuns(params: ListRoutineRunsParams): Promise<RoutineRunRow[]>
}
