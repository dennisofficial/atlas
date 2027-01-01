import type { BacklogActor } from './entry'
import type {
  BacklogBasis,
  BacklogItem,
  BacklogPullRequest,
  EBacklogPullRequestState,
} from './item'

export enum EBacklogChange {
  Edit = 'edit',
  Release = 'release',
  EndClaim = 'end-claim',
  LinkPullRequest = 'link-pull-request',
  PullRequestMoved = 'pull-request-moved',
  Drop = 'drop',
  Ship = 'ship',
  Reopen = 'reopen',
  Ask = 'ask',
  Answer = 'answer',
  Discuss = 'discuss',
}

export enum EClaimEnd {
  Archived = 'archived',
  Failed = 'failed',
}

export type BacklogFields = {
  title?: string | undefined
  routineId?: string | null | undefined
  problem?: string | undefined
  evidence?: string | undefined
  report?: string | undefined
}

export type BacklogQuestion = {
  question: string
  options: readonly string[]
  recommended: string
  why: string
}

export type BacklogAnswerDraft = {
  option?: string | undefined
  text?: string | undefined
}

export type BacklogChange =
  | { type: EBacklogChange.Edit; fields: BacklogFields }
  | { type: EBacklogChange.Release; note?: string | undefined }
  | { type: EBacklogChange.EndClaim; sessionId: string; cause: EClaimEnd }
  | { type: EBacklogChange.LinkPullRequest; pullRequest: BacklogPullRequest }
  | { type: EBacklogChange.PullRequestMoved; state: EBacklogPullRequestState }
  | { type: EBacklogChange.Drop; reason: string; basis?: BacklogBasis | undefined }
  | { type: EBacklogChange.Ship; note?: string | undefined }
  | { type: EBacklogChange.Reopen; note?: string | undefined }
  | { type: EBacklogChange.Ask; question: BacklogQuestion }
  | ({ type: EBacklogChange.Answer } & BacklogAnswerDraft)
  | { type: EBacklogChange.Discuss; sessionId: string }

export type BacklogChangeRequest = { change: BacklogChange; by: BacklogActor; at: string }

export enum EBacklogRefusal {
  Held = 'held',
  Overlap = 'overlap',
  OverLimit = 'over-limit',
  Undecided = 'undecided',
  Closed = 'closed',
  NotHeld = 'not-held',
  NotClosed = 'not-closed',
  NotAsked = 'not-asked',
  UnknownOption = 'unknown-option',
  EmptyAnswer = 'empty-answer',
}

export type BacklogRefusal =
  | { kind: Exclude<EBacklogRefusal, EBacklogRefusal.Overlap | EBacklogRefusal.OverLimit> }
  | { kind: EBacklogRefusal.Overlap; other: BacklogItem; path: string }
  | { kind: EBacklogRefusal.OverLimit; limit: number }
