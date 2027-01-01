import type {
  BacklogEntry,
  BacklogItem,
  FactorySettings,
  InboxEntry,
  JsonValue,
  Lease,
} from '@dltech/atlas-core'

import type { RoutineKpiPointRow, RoutineKpiRow } from '../../routine-kpi-port'
import { subscriptionSubjectKey } from '../../port'
import type { McpTaskRow } from '../../mcp-task-port'
import type { ChangeBlobState } from './memory-changes'
import type { ContextFileRow } from '../../context-files'
import type {
  BlobRow,
  WorktreeChangesWrite,
  ControlSessionRow,
  InsertRoutineRunParams,
  RoutineRow,
  PrStateRow,
  SessionBranchRow,
  SessionPullRequestRow,
  SubscriptionLease,
  SubscriptionLeaseKey,
  SubscriptionRow,
  CheckpointRow,
  SessionViewRow,
  StoredEvent,
  ThreadRow,
  TrackingTarget,
} from '../../port'

export type SessionRow = ControlSessionRow & {
  nextInboxId: number
  titledFromInboxId: number | null
  readSeq: number | null
}

export const sessionRowOf = (row: SessionRow): ControlSessionRow => {
  const {
    nextInboxId: _nextInboxId,
    titledFromInboxId: _titledFrom,
    readSeq: _readSeq,
    ...session
  } = row
  return { ...session }
}

export type EffectReceiptEntry = { result: JsonValue } | 'claimed'

export type MemoryProject = {
  name: string
  ownerUserId: string
  backlogLimit?: number | undefined
  repos?: readonly string[] | undefined
  factory?: FactorySettings | undefined
}

export type State = {
  sessions: Map<string, SessionRow>
  projects: Map<string, MemoryProject>
  threads: Map<string, ThreadRow>
  events: Map<string, StoredEvent[]>
  eventIds: Set<string>
  leases: Map<string, Lease>
  inbox: Map<string, InboxEntry[]>
  blobs: Map<string, BlobRow>
  blobRefs: Set<string>
  changeBlobs: Map<string, ChangeBlobState>
  contextFiles: Map<string, ContextFileRow>
  contextRestorePending: Map<string, string>
  worktreeChanges: Map<string, WorktreeChangesWrite>
  notifications: string[]
  views: Map<string, SessionViewRow>
  checkpoints: Map<string, CheckpointRow[]>
  sessionBranches: Map<string, SessionBranchRow>
  sessionPullRequests: Map<string, SessionPullRequestRow>
  prStates: Map<string, PrStateRow>
  subscriptionLeases: Map<string, SubscriptionLease & { expiresAt: string }>
  subscriptions: Map<string, SubscriptionRow>
  mcpTasks: Map<string, McpTaskRow>
  backlog: Map<string, BacklogItem>
  backlogEntries: Map<string, BacklogEntry[]>
  backlogChanges: string[]
  trackingTargets: Map<string, TrackingTarget>
  routines: Map<string, RoutineRow>
  routineRuns: InsertRoutineRunParams[]
  routineKpis: RoutineKpiRow[]
  routineKpiPoints: RoutineKpiPointRow[]
  routineChanges: string[]
  accessNames: Map<string, readonly string[]>
  userSettings: Map<string, string>
  effectReceipts: Map<string, EffectReceiptEntry>
}

const PREPARE_HISTORY_TYPES: ReadonlySet<string> = new Set([
  'workspace-prepared',
  'user-said',
  'workspace-prepare-failed',
  'session-start-failed',
])

export const refKey = (params: { sessionId: string; hash: string }): string =>
  `${params.sessionId}${params.hash}`

export const emptyState = (): State => ({
  sessions: new Map(),
  projects: new Map(),
  threads: new Map(),
  events: new Map(),
  eventIds: new Set(),
  leases: new Map(),
  inbox: new Map(),
  blobs: new Map(),
  blobRefs: new Set(),
  changeBlobs: new Map(),
  contextFiles: new Map(),
  contextRestorePending: new Map(),
  worktreeChanges: new Map(),
  notifications: [],
  views: new Map(),
  checkpoints: new Map(),
  sessionBranches: new Map(),
  sessionPullRequests: new Map(),
  prStates: new Map(),
  subscriptionLeases: new Map(),
  subscriptions: new Map(),
  mcpTasks: new Map(),
  backlog: new Map(),
  backlogEntries: new Map(),
  backlogChanges: [],
  trackingTargets: new Map(),
  routines: new Map(),
  routineRuns: [],
  routineKpis: [],
  routineKpiPoints: [],
  routineChanges: [],
  accessNames: new Map(),
  userSettings: new Map(),
  effectReceipts: new Map(),
})

export const cloneState = (state: State): State => ({
  sessions: new Map([...state.sessions].map(([key, value]) => [key, { ...value }])),
  projects: new Map(state.projects),
  threads: new Map([...state.threads].map(([key, value]) => [key, { ...value }])),
  events: new Map([...state.events].map(([key, value]) => [key, [...value]])),
  eventIds: new Set(state.eventIds),
  leases: new Map([...state.leases].map(([key, value]) => [key, { ...value }])),
  inbox: new Map([...state.inbox].map(([key, value]) => [key, value.map((e) => ({ ...e }))])),
  blobs: new Map([...state.blobs].map(([key, value]) => [key, { ...value }])),
  blobRefs: new Set(state.blobRefs),
  changeBlobs: new Map([...state.changeBlobs].map(([key, value]) => [key, { ...value }])),
  contextFiles: new Map([...state.contextFiles].map(([key, value]) => [key, { ...value }])),
  contextRestorePending: new Map(state.contextRestorePending),
  worktreeChanges: new Map(
    [...state.worktreeChanges].map(([key, value]) => [
      key,
      { ...value, files: value.files.map((file) => ({ ...file })) },
    ]),
  ),
  notifications: [...state.notifications],
  views: new Map([...state.views].map(([key, value]) => [key, { ...value }])),
  checkpoints: new Map(
    [...state.checkpoints].map(([key, rows]) => [key, rows.map((row) => ({ ...row }))]),
  ),
  sessionBranches: new Map([...state.sessionBranches].map(([key, value]) => [key, { ...value }])),
  sessionPullRequests: new Map(
    [...state.sessionPullRequests].map(([key, value]) => [key, { ...value }]),
  ),
  prStates: new Map(state.prStates),
  subscriptionLeases: new Map(
    [...state.subscriptionLeases].map(([key, value]) => [key, { ...value }]),
  ),
  subscriptions: new Map(
    [...state.subscriptions].map(([key, value]) => [key, { ...value, events: [...value.events] }]),
  ),
  mcpTasks: new Map([...state.mcpTasks].map(([key, value]) => [key, { ...value }])),
  backlog: new Map(state.backlog),
  backlogEntries: new Map(state.backlogEntries),
  backlogChanges: [...state.backlogChanges],
  trackingTargets: new Map([...state.trackingTargets].map(([key, value]) => [key, { ...value }])),
  routines: new Map([...state.routines].map(([key, value]) => [key, { ...value }])),
  routineRuns: state.routineRuns.map((run) => ({ ...run })),
  routineKpis: [...state.routineKpis],
  routineKpiPoints: [...state.routineKpiPoints],
  routineChanges: [...state.routineChanges],
  accessNames: new Map(state.accessNames),
  userSettings: new Map(state.userSettings),
  effectReceipts: new Map(state.effectReceipts),
})

export const hasPrepareHistory = (log: readonly StoredEvent[]): boolean =>
  log.some((event) => PREPARE_HISTORY_TYPES.has(event.type))

const inboxHeadOf = (event: StoredEvent): number =>
  (JSON.parse(event.canonical) as { inboxHead: number }).inboxHead

export const idleHeadOf = (log: readonly StoredEvent[]): number => {
  const released = log.findLast((event) => event.type === 'idle-released')
  return released === undefined ? 0 : inboxHeadOf(released)
}

const START_FAILURE_ENDERS: ReadonlySet<string> = new Set([
  'user-said',
  'assistant-said',
  'workspace-prepared',
  'workspace-prepare-failed',
  'run-failed',
  'session-start-retried',
  'workspace-attempt-started',
])

const activePrepareFailureOf = (log: readonly StoredEvent[]): number | undefined => {
  if (log.some((event) => event.type === 'workspace-prepared' || event.type === 'user-said')) {
    return undefined
  }
  const failed = log.findLast((event) => event.type === 'workspace-prepare-failed')
  return failed === undefined ? undefined : inboxHeadOf(failed)
}

const activeStartFailureOf = (log: readonly StoredEvent[]): number | undefined => {
  const index = log.findLastIndex((event) => event.type === 'session-start-failed')
  const failed = log[index]
  if (failed === undefined) return undefined
  if (log.slice(index + 1).some((event) => START_FAILURE_ENDERS.has(event.type))) return undefined
  return inboxHeadOf(failed)
}

export const activeFailureOf = (log: readonly StoredEvent[]): { inboxHead: number } | undefined => {
  const heads = [activePrepareFailureOf(log), activeStartFailureOf(log)].filter(
    (head): head is number => head !== undefined,
  )
  return heads.length === 0 ? undefined : { inboxHead: Math.max(...heads) }
}

export const prKey = (params: { repo: string; number: number }): string =>
  `${params.repo}#${params.number}`

export const branchKey = (params: {
  sessionId: string
  headRepo: string
  branch: string
}): string => `${params.sessionId} ${params.headRepo} ${params.branch}`

export const sessionPullRequestKey = (params: {
  sessionId: string
  repo: string
  number: number
}): string => `${params.sessionId} ${params.repo}#${params.number}`

export const subscriptionLeaseKey = (params: SubscriptionLeaseKey): string =>
  `${params.userId} ${params.threadId} ${params.repo}${subscriptionSubjectKey(params.subject)}`

export const trackingTargetKey = (params: TrackingTarget): string =>
  `${params.userId} ${params.kind} ${params.repoFullName} ${params.branch} ${params.prNumber ?? ''}`
