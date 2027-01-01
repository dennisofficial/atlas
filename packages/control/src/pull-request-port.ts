import type { PrChecks } from './session-rows'

export type SessionBranchRow = {
  sessionId: string
  headRepo: string
  branch: string
  firstSeenSeq: number
  firstSeenAt: string | null
}

export type SessionPullRequestRow = {
  sessionId: string
  repo: string
  number: number
}

export type PrHead = { headRepo: string; branch: string }

export type PrRef = { repo: string; number: number }

export type PrStateRow = {
  repo: string
  number: number
  title: string
  state: string
  headSha: string
  checksRunning: number
  checksPassed: number
  checksFailed: number
  checksExpected: number
  mergeQueued: boolean
  autoMerge: boolean
  mergeable: boolean | null
  updatedAt: string
  closedAt?: string | null | undefined
  mergedAt?: string | null | undefined
  headRepoFullName?: string | null | undefined
  headBranch?: string | undefined
}

export type TrackedPullRequestState = {
  title: string
  state: string
  headSha: string
  checks: PrChecks
  mergeable: boolean | null
  mergeQueued: boolean
  autoMerge: boolean
  updatedAt: string
}

export type TrackedPullRequestRow = {
  sessionId: string
  repo: string
  number: number
  url: string
  branch: string
  state: TrackedPullRequestState
}

export type TrackingTargetKind = 'head' | 'pull-request'

export type TrackingTarget = {
  userId: string
  kind: TrackingTargetKind
  repoFullName: string
  branch: string
  prNumber: number | null
  liveUntil: string | null
}

export type ReleasePullRequestTrackingParams = {
  userId: string
  repoFullName: string
  prNumber: number
  at: string
}

export interface PullRequestTx {
  insertSessionBranches(rows: readonly SessionBranchRow[]): Promise<void>
  insertSessionPullRequests(rows: readonly SessionPullRequestRow[]): Promise<void>
  sessionsTrackingHead(head: PrHead): Promise<string[]>
  sessionsTrackingPullRequest(pullRequest: PrRef): Promise<string[]>
  readTrackedPullRequests(sessionIds: readonly string[]): Promise<TrackedPullRequestRow[]>
  upsertTrackingTarget(params: TrackingTarget): Promise<void>
  releasePullRequestTracking(params: ReleasePullRequestTrackingParams): Promise<void>
  lockPullRequests(repo: string): Promise<void>
  lockPullRequestHeads(heads: readonly PrHead[]): Promise<void>
  readPullRequestState(pullRequest: PrRef): Promise<string | undefined>
  openPullRequestsOfBranches(params: { sessionId: string; since: string }): Promise<PrRef[]>
}
