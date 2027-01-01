import {
  type BacklogChange,
  type BacklogChangeRequest,
  EBacklogChange,
  EBacklogRefusal,
} from './change'
import { type BacklogActor, backlogEntryOf, EBacklogActor, EBacklogEntryKind } from './entry'
import {
  type BacklogBasis,
  type BacklogItem,
  EBacklogPullRequestState,
  EBacklogState,
  hasOpenPullRequest,
  isClosedBacklogState,
  pullRequestNameOf,
} from './item'
import { stepAnswer, stepAsk } from './step-decision'
import { changed, isHeldByAnother, refused, unchanged, withoutHolder } from './step-outcomes'
import { movedPullRequest, pullRequestEntryOf, withPullRequestState } from './step-pull-request'
import type { BacklogStep } from './step-result'

type StepArgs<T extends EBacklogChange> = {
  item: BacklogItem
  change: Extract<BacklogChange, { type: T }>
  by: BacklogActor
  at: string
}

const closedAs = (args: {
  item: BacklogItem
  state: EBacklogState.Shipped | EBacklogState.Dropped
  reason: string | null
  at: string
}): BacklogItem => ({
  ...withoutHolder(args.item),
  state: args.state,
  reason: args.reason,
  closedAt: args.at,
})

const EDIT_FIELD_NAMES = {
  title: 'title',
  routineId: 'routine',
  problem: 'problem',
  evidence: 'evidence',
  report: 'report',
}

const EDIT_FIELDS = ['title', 'routineId', 'problem', 'evidence', 'report'] as const

const stepEdit = ({ item, change, by, at }: StepArgs<EBacklogChange.Edit>): BacklogStep => {
  const { title, routineId, problem, evidence, report } = change.fields
  const next = {
    title: title ?? item.title,
    routineId: routineId === undefined ? item.routineId : routineId,
    problem: problem ?? item.problem,
    evidence: evidence ?? item.evidence,
    report: report ?? item.report,
  }
  const fields = EDIT_FIELDS.filter((field) => next[field] !== item[field])
  if (fields.length === 0) return unchanged(item)
  const note = fields.map((field) => EDIT_FIELD_NAMES[field]).join(', ')
  return changed({
    item: { ...item, ...next },
    at,
    entries: [backlogEntryOf({ kind: EBacklogEntryKind.Edited, by, note, at })],
  })
}

const stepRelease = ({ item, change, by, at }: StepArgs<EBacklogChange.Release>): BacklogStep => {
  if (item.sessionId === null) return refused(EBacklogRefusal.NotHeld)
  if (isHeldByAnother({ item, by })) return refused(EBacklogRefusal.Held)
  const entry = backlogEntryOf({
    kind: EBacklogEntryKind.Released,
    by,
    sessionId: item.sessionId,
    note: change.note,
    at,
  })
  return changed({ item: withoutHolder(item), at, entries: [entry] })
}

const stepEndClaim = ({ item, change, by, at }: StepArgs<EBacklogChange.EndClaim>): BacklogStep => {
  if (item.sessionId !== change.sessionId) return unchanged(item)
  const entry = backlogEntryOf({
    kind: EBacklogEntryKind.ClaimEnded,
    by,
    sessionId: change.sessionId,
    note: change.cause,
    at,
  })
  return changed({ item: withoutHolder(item), at, entries: [entry] })
}

const stepLink = ({
  item,
  change,
  by,
  at,
}: StepArgs<EBacklogChange.LinkPullRequest>): BacklogStep => {
  const { pullRequest } = change
  const held = item.pullRequest
  if (isHeldByAnother({ item, by })) return refused(EBacklogRefusal.Held)
  if (isClosedBacklogState(item.state)) return refused(EBacklogRefusal.Closed)
  const same = held !== null && pullRequestNameOf(held) === pullRequestNameOf(pullRequest)
  if (same && held.state === pullRequest.state) return unchanged(item)
  const taken =
    by.kind === EBacklogActor.Session &&
    item.state === EBacklogState.Found &&
    pullRequest.state === EBacklogPullRequestState.Open
      ? { sessionId: by.sessionId, lastSessionId: by.sessionId, claimedAt: at }
      : {}
  const linked = withPullRequestState({
    item: { ...item, ...taken, pullRequest },
    state: pullRequest.state,
    at,
  })
  const entry = backlogEntryOf({
    kind: EBacklogEntryKind.PullRequestLinked,
    by,
    sessionId: item.sessionId,
    note: pullRequestNameOf(pullRequest),
    at,
  })
  const shipped =
    linked.state === EBacklogState.Shipped
      ? [pullRequestEntryOf({ item, pullRequest, by, at })]
      : []
  return changed({ item: linked, at, entries: [entry, ...shipped] })
}

const stepMoved = ({ item, change, by, at }: StepArgs<EBacklogChange.PullRequestMoved>) => {
  const moved = movedPullRequest({ item, state: change.state, by, at })
  return moved === undefined ? unchanged(item) : changed({ ...moved, at })
}

const sameBasis = (left: BacklogBasis | null, right: BacklogBasis | null): boolean =>
  left?.commit === right?.commit && left?.files.join('\n') === right?.files.join('\n')

const stepDrop = ({ item, change, by, at }: StepArgs<EBacklogChange.Drop>): BacklogStep => {
  if (isHeldByAnother({ item, by })) return refused(EBacklogRefusal.Held)
  if (item.state === EBacklogState.Shipped) return refused(EBacklogRefusal.Closed)
  const standing = item.state === EBacklogState.Dropped ? item.basis : null
  const { reason, basis = standing } = change
  const same = item.reason === reason && sameBasis(item.basis, basis)
  if (item.state === EBacklogState.Dropped && same) return unchanged(item)
  const dropped = closedAs({ item, state: EBacklogState.Dropped, reason, at })
  return changed({
    item: { ...dropped, basis },
    at,
    entries: [backlogEntryOf({ kind: EBacklogEntryKind.Dropped, by, note: reason, at })],
  })
}

const stepShip = ({ item, change, by, at }: StepArgs<EBacklogChange.Ship>): BacklogStep => {
  if (item.state === EBacklogState.Shipped) return unchanged(item)
  if (isHeldByAnother({ item, by })) return refused(EBacklogRefusal.Held)
  if (item.state === EBacklogState.Dropped) return refused(EBacklogRefusal.Closed)
  return changed({
    item: closedAs({ item, state: EBacklogState.Shipped, reason: null, at }),
    at,
    entries: [backlogEntryOf({ kind: EBacklogEntryKind.Shipped, by, note: change.note, at })],
  })
}

const stepReopen = ({ item, change, by, at }: StepArgs<EBacklogChange.Reopen>): BacklogStep => {
  if (!isClosedBacklogState(item.state)) return refused(EBacklogRefusal.NotClosed)
  const state = hasOpenPullRequest(item) ? EBacklogState.InReview : EBacklogState.Found
  return changed({
    item: { ...item, state, reason: null, basis: null, closedAt: null },
    at,
    entries: [backlogEntryOf({ kind: EBacklogEntryKind.Reopened, by, note: change.note, at })],
  })
}

const stepDiscuss = ({ item, change, by, at }: StepArgs<EBacklogChange.Discuss>): BacklogStep => {
  const { sessionId } = change
  return changed({
    item: { ...item, lastSessionId: sessionId },
    at,
    entries: [backlogEntryOf({ kind: EBacklogEntryKind.Discussed, by, sessionId, at })],
  })
}

export const stepBacklogItem = ({
  item,
  change,
  by,
  at,
}: BacklogChangeRequest & { item: BacklogItem }): BacklogStep => {
  switch (change.type) {
    case EBacklogChange.Edit:
      return stepEdit({ item, change, by, at })
    case EBacklogChange.Release:
      return stepRelease({ item, change, by, at })
    case EBacklogChange.EndClaim:
      return stepEndClaim({ item, change, by, at })
    case EBacklogChange.LinkPullRequest:
      return stepLink({ item, change, by, at })
    case EBacklogChange.PullRequestMoved:
      return stepMoved({ item, change, by, at })
    case EBacklogChange.Drop:
      return stepDrop({ item, change, by, at })
    case EBacklogChange.Ship:
      return stepShip({ item, change, by, at })
    case EBacklogChange.Reopen:
      return stepReopen({ item, change, by, at })
    case EBacklogChange.Ask:
      return stepAsk({ item, change, by, at })
    case EBacklogChange.Answer:
      return stepAnswer({ item, change, by, at })
    case EBacklogChange.Discuss:
      return stepDiscuss({ item, change, by, at })
  }
}
