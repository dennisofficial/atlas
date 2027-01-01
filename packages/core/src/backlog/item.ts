import { z } from 'zod'

import { EPrState } from '../github/pr-observation'

export enum EBacklogState {
  Found = 'found',
  InProgress = 'in-progress',
  InReview = 'in-review',
  NeedsDecision = 'needs-decision',
  Shipped = 'shipped',
  Dropped = 'dropped',
}

export enum EBacklogPullRequestState {
  Open = 'open',
  Closed = 'closed',
  Merged = 'merged',
}

export const BACKLOG_TITLE_MAX = 200
export const BACKLOG_PROBLEM_MAX = 10_000
export const BACKLOG_EVIDENCE_MAX = 20_000
export const BACKLOG_REPORT_MAX = 100_000
export const BACKLOG_COMMIT_MAX = 64
export const BACKLOG_NOTE_MAX = 4_000
export const BACKLOG_OPTION_MAX = 500
export const BACKLOG_OPTIONS_MIN = 2
export const BACKLOG_OPTIONS_MAX = 8
export const BACKLOG_AREA_MAX = 50
export const BACKLOG_PATH_MAX = 300

export const CLOSED_BACKLOG_STATES: readonly EBacklogState[] = [
  EBacklogState.Shipped,
  EBacklogState.Dropped,
]

export const OPEN_BACKLOG_STATES: readonly EBacklogState[] = [
  EBacklogState.NeedsDecision,
  EBacklogState.InProgress,
  EBacklogState.InReview,
  EBacklogState.Found,
]

export const backlogPullRequestSchema = z.strictObject({
  repo: z.string().min(1),
  number: z.number().int().positive(),
  state: z.enum(EBacklogPullRequestState),
})

export const backlogAnswerSchema = z.strictObject({
  option: z.string().min(1).nullable(),
  text: z.string().min(1).nullable(),
  at: z.string().min(1),
})

export const backlogDecisionSchema = z.strictObject({
  question: z.string().min(1),
  options: z.array(z.string().min(1)),
  recommended: z.string().min(1),
  why: z.string().min(1),
  askedAt: z.string().min(1),
  askedBy: z.string().min(1).nullable(),
  answer: backlogAnswerSchema.nullable(),
})

export const backlogBasisSchema = z.strictObject({
  commit: z.string().min(1).nullable(),
  files: z.array(z.string().min(1)),
})

export const backlogItemSchema = z.strictObject({
  projectId: z.string().min(1),
  number: z.number().int().positive(),
  title: z.string().min(1),
  routineId: z.string().min(1).nullable(),
  problem: z.string(),
  evidence: z.string(),
  report: z.string(),
  position: z.number(),
  state: z.enum(EBacklogState),
  reason: z.string().nullable(),
  basis: backlogBasisSchema.nullable(),
  sessionId: z.string().min(1).nullable(),
  claimedAt: z.string().nullable(),
  foundBySessionId: z.string().min(1).nullable(),
  lastSessionId: z.string().min(1).nullable(),
  area: z.array(z.string().min(1)),
  pullRequest: backlogPullRequestSchema.nullable(),
  decision: backlogDecisionSchema.nullable(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  closedAt: z.string().nullable(),
})

export type BacklogPullRequest = z.infer<typeof backlogPullRequestSchema>
export type BacklogAnswer = z.infer<typeof backlogAnswerSchema>
export type BacklogDecision = z.infer<typeof backlogDecisionSchema>
export type BacklogBasis = z.infer<typeof backlogBasisSchema>
export type BacklogItem = z.infer<typeof backlogItemSchema>

export const isClosedBacklogState = (state: EBacklogState): boolean =>
  CLOSED_BACKLOG_STATES.includes(state)

export const isAnsweredBacklogItem = (item: Pick<BacklogItem, 'decision'>): boolean =>
  item.decision !== null && item.decision.answer !== null

export const hasOpenPullRequest = (item: Pick<BacklogItem, 'pullRequest'>): boolean =>
  item.pullRequest?.state === EBacklogPullRequestState.Open

export const isActiveBacklogState = (state: EBacklogState): boolean =>
  state === EBacklogState.InProgress || state === EBacklogState.InReview

export const backlogPullRequestStateOf = (state: string): EBacklogPullRequestState => {
  if (state === EPrState.Merged) return EBacklogPullRequestState.Merged
  if (state === EPrState.Closed) return EBacklogPullRequestState.Closed
  return EBacklogPullRequestState.Open
}

export const pullRequestNameOf = (pullRequest: Pick<BacklogPullRequest, 'repo' | 'number'>) =>
  `${pullRequest.repo}#${pullRequest.number}`
