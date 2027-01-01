import { type BacklogActor, type BacklogEntry, backlogEntryOf, EBacklogEntryKind } from './entry'
import {
  type BacklogItem,
  type BacklogPullRequest,
  EBacklogPullRequestState,
  EBacklogState,
  hasOpenPullRequest,
  isClosedBacklogState,
  pullRequestNameOf,
} from './item'

const ENTRY_OF_STATE: Record<EBacklogPullRequestState, EBacklogEntryKind> = {
  [EBacklogPullRequestState.Open]: EBacklogEntryKind.PullRequestReopened,
  [EBacklogPullRequestState.Closed]: EBacklogEntryKind.PullRequestClosed,
  [EBacklogPullRequestState.Merged]: EBacklogEntryKind.Shipped,
}

const noteOf = (pullRequest: BacklogPullRequest): string => {
  const name = pullRequestNameOf(pullRequest)
  if (pullRequest.state === EBacklogPullRequestState.Merged) return `${name} merged`
  if (pullRequest.state === EBacklogPullRequestState.Closed) return `${name} closed without a merge`
  return `${name} opened again`
}

export const pullRequestEntryOf = (args: {
  item: BacklogItem
  pullRequest: BacklogPullRequest
  by: BacklogActor
  at: string
}): BacklogEntry =>
  backlogEntryOf({
    kind: ENTRY_OF_STATE[args.pullRequest.state],
    by: args.by,
    sessionId: args.item.sessionId,
    note: noteOf(args.pullRequest),
    at: args.at,
  })

export const withPullRequestState = (args: {
  item: BacklogItem
  state: EBacklogPullRequestState
  at: string
}): BacklogItem => {
  const { item } = args
  const unheld = { sessionId: null, claimedAt: null }
  switch (args.state) {
    case EBacklogPullRequestState.Merged:
      return { ...item, ...unheld, state: EBacklogState.Shipped, reason: null, closedAt: args.at }
    case EBacklogPullRequestState.Open:
      return item.state === EBacklogState.NeedsDecision
        ? item
        : { ...item, state: EBacklogState.InReview }
    case EBacklogPullRequestState.Closed:
      return item.state === EBacklogState.InReview
        ? { ...item, ...unheld, state: EBacklogState.Found }
        : item
  }
}

export const movedPullRequest = (args: {
  item: BacklogItem
  state: EBacklogPullRequestState
  by: BacklogActor
  at: string
}): { item: BacklogItem; entries: readonly BacklogEntry[] } | undefined => {
  const { item, state, by, at } = args
  if (item.pullRequest === null || item.pullRequest.state === state) return undefined
  const pullRequest = { ...item.pullRequest, state }
  const followed = { ...item, pullRequest }
  if (isClosedBacklogState(item.state)) return { item: followed, entries: [] }
  return {
    item: withPullRequestState({ item: followed, state, at }),
    entries: [pullRequestEntryOf({ item, pullRequest, by, at })],
  }
}

export const autoLinkTargetOf = (held: readonly BacklogItem[]): BacklogItem | undefined => {
  const waiting = held.filter(
    (item) => item.state === EBacklogState.InProgress && !hasOpenPullRequest(item),
  )
  return waiting.length === 1 ? waiting[0] : undefined
}
