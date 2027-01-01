import type { BacklogChange, BacklogChangeRequest, BacklogRefusal } from './change'
import { EBacklogChange, EBacklogRefusal } from './change'
import { occupiesArea } from './claim'
import { type BacklogActor, type BacklogEntry, backlogEntryOf, EBacklogActor } from './entry'
import { EBacklogEntryKind } from './entry'
import {
  type BacklogItem,
  EBacklogPullRequestState,
  EBacklogState,
  hasOpenPullRequest,
  isClosedBacklogState,
  pullRequestNameOf,
} from './item'
import { movedPullRequest, pullRequestEntryOf, withPullRequestState } from './step-pull-request'
import type { BacklogStep } from './step-result'

type ChangeOf<T extends EBacklogChange> = Extract<BacklogChange, { type: T }>
type StepArgs<T extends EBacklogChange> = {
  item: BacklogItem
  change: ChangeOf<T>
  by: BacklogActor
  at: string
}

type PlainRefusal = Exclude<
  BacklogRefusal['kind'],
  EBacklogRefusal.Overlap | EBacklogRefusal.OverLimit
>

const refused = (kind: PlainRefusal): BacklogStep => ({ ok: false, refusal: { kind } })

const unchanged = (item: BacklogItem): BacklogStep => ({ ok: true, item, entries: [] })

const changed = (args: {
  item: BacklogItem
  at: string
  entries: readonly BacklogEntry[]
}): BacklogStep => ({
  ok: true,
  item: {
    ...args.item,
    area: occupiesArea(args.item) ? args.item.area : [],
    updatedAt: args.at,
  },
  entries: args.entries,
})

const isHeldByAnother = (args: { item: BacklogItem; by: BacklogActor }): boolean =>
  args.by.kind === EBacklogActor.Session &&
  args.item.sessionId !== null &&
  args.item.sessionId !== args.by.sessionId

const withoutHolder = (item: BacklogItem): BacklogItem => ({
  ...item,
  state: item.state === EBacklogState.InProgress ? EBacklogState.Found : item.state,
  sessionId: null,
  claimedAt: null,
})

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

const stepEdit = ({ item, change, by, at }: StepArgs<EBacklogChange.Edit>): BacklogStep => {
  const { title, routineId, problem, evidence } = change.fields
  const next = {
    title: title ?? item.title,
    routineId: routineId === undefined ? item.routineId : routineId,
    problem: problem ?? item.problem,
    evidence: evidence ?? item.evidence,
  }
  const names = { title: 'title', routineId: 'routine', problem: 'problem', evidence: 'evidence' }
  const fields = (['title', 'routineId', 'problem', 'evidence'] as const).filter(
    (field) => next[field] !== item[field],
  )
  if (fields.length === 0) return unchanged(item)
  const note = fields.map((field) => names[field]).join(', ')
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
      ? { sessionId: by.sessionId, claimedAt: at }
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

const stepDrop = ({ item, change, by, at }: StepArgs<EBacklogChange.Drop>): BacklogStep => {
  if (isHeldByAnother({ item, by })) return refused(EBacklogRefusal.Held)
  if (item.state === EBacklogState.Shipped) return refused(EBacklogRefusal.Closed)
  if (item.state === EBacklogState.Dropped && item.reason === change.reason) return unchanged(item)
  return changed({
    item: closedAs({ item, state: EBacklogState.Dropped, reason: change.reason, at }),
    at,
    entries: [backlogEntryOf({ kind: EBacklogEntryKind.Dropped, by, note: change.reason, at })],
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
    item: { ...item, state, reason: null, closedAt: null },
    at,
    entries: [backlogEntryOf({ kind: EBacklogEntryKind.Reopened, by, note: change.note, at })],
  })
}

const stepAsk = ({ item, change, by, at }: StepArgs<EBacklogChange.Ask>): BacklogStep => {
  const { question, options, recommended, why } = change.question
  if (isHeldByAnother({ item, by })) return refused(EBacklogRefusal.Held)
  if (isClosedBacklogState(item.state)) return refused(EBacklogRefusal.Closed)
  if (!options.includes(recommended)) return refused(EBacklogRefusal.UnknownOption)
  const askedBy = by.kind === EBacklogActor.Session ? by.sessionId : null
  return changed({
    item: {
      ...withoutHolder(item),
      state: EBacklogState.NeedsDecision,
      decision: {
        question,
        options: [...options],
        recommended,
        why,
        askedAt: at,
        askedBy,
        answer: null,
      },
    },
    at,
    entries: [backlogEntryOf({ kind: EBacklogEntryKind.Asked, by, note: question, at })],
  })
}

const ANSWERABLE: readonly EBacklogState[] = [EBacklogState.NeedsDecision, EBacklogState.Found]

const stepAnswer = ({ item, change, by, at }: StepArgs<EBacklogChange.Answer>): BacklogStep => {
  const { decision } = item
  const option = change.option ?? null
  const text = change.text ?? null
  if (isHeldByAnother({ item, by }) || item.sessionId !== null) return refused(EBacklogRefusal.Held)
  if (isClosedBacklogState(item.state)) return refused(EBacklogRefusal.Closed)
  if (decision === null || !ANSWERABLE.includes(item.state))
    return refused(EBacklogRefusal.NotAsked)
  if (option === null && text === null) return refused(EBacklogRefusal.EmptyAnswer)
  if (option !== null && !decision.options.includes(option)) {
    return refused(EBacklogRefusal.UnknownOption)
  }
  const note = [option, text].filter((part) => part !== null).join('\n\n')
  return changed({
    item: {
      ...item,
      state: hasOpenPullRequest(item) ? EBacklogState.InReview : EBacklogState.Found,
      decision: { ...decision, answer: { option, text, at } },
    },
    at,
    entries: [backlogEntryOf({ kind: EBacklogEntryKind.Answered, by, note, at })],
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
  }
}
