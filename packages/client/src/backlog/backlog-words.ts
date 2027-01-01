import {
  type BacklogDecision,
  EBacklogActor,
  EBacklogEntryKind,
  EBacklogState,
  pullRequestNameOf,
} from '@dltech/atlas-core'
import type { BacklogEntryView, BacklogItemSummary } from '@dltech/atlas-protocol'

export const BACKLOG_STATE_WORD: Record<EBacklogState, string> = {
  [EBacklogState.Found]: 'found',
  [EBacklogState.InProgress]: 'in progress',
  [EBacklogState.InReview]: 'in review',
  [EBacklogState.NeedsDecision]: 'needs decision',
  [EBacklogState.Shipped]: 'shipped',
  [EBacklogState.Dropped]: 'dropped',
}

const ENTRY_WORD: Record<EBacklogEntryKind, string> = {
  [EBacklogEntryKind.Added]: 'added the item',
  [EBacklogEntryKind.Edited]: 'edited',
  [EBacklogEntryKind.Moved]: 'moved it',
  [EBacklogEntryKind.Claimed]: 'took the item:',
  [EBacklogEntryKind.Released]: 'gave the item back',
  [EBacklogEntryKind.ClaimEnded]: 'ended the claim: session',
  [EBacklogEntryKind.PullRequestLinked]: 'linked',
  [EBacklogEntryKind.PullRequestReopened]: 'reopened:',
  [EBacklogEntryKind.PullRequestClosed]: 'put it back:',
  [EBacklogEntryKind.Shipped]: 'shipped it',
  [EBacklogEntryKind.Discussed]: 'opened a session about it',
  [EBacklogEntryKind.Dropped]: 'dropped it:',
  [EBacklogEntryKind.Reopened]: 'reopened it',
  [EBacklogEntryKind.Asked]: 'asked:',
  [EBacklogEntryKind.Answered]: 'answered:',
}

const actorNameOf = (entry: BacklogEntryView): string => {
  switch (entry.actor) {
    case EBacklogActor.Operator:
      return 'You'
    case EBacklogActor.Github:
      return 'GitHub'
    case EBacklogActor.Atlas:
      return 'Atlas'
    case EBacklogActor.Session:
      return entry.sessionTitle ?? 'A session'
  }
}

export const backlogEntryLineOf = (
  entry: BacklogEntryView,
): { actor: string; action: string; note: string | null } => ({
  actor: actorNameOf(entry),
  action: ENTRY_WORD[entry.kind],
  note: entry.note,
})

export const backlogPullRequestUrlOf = (pullRequest: { repo: string; number: number }): string =>
  `https://github.com/${pullRequest.repo}/pull/${pullRequest.number}`

export const backlogMetaOf = (item: BacklogItemSummary): readonly string[] =>
  [
    item.routineName,
    item.pullRequest === null ? null : pullRequestNameOf(item.pullRequest),
    item.state === EBacklogState.Dropped ? item.reason : null,
  ].filter((part) => part !== null)

export const backlogAnswerLineOf = (decision: BacklogDecision | null): string | null => {
  const answer = decision?.answer ?? null
  if (answer === null) return null
  return [answer.option, answer.text].filter((part) => part !== null).join('. ')
}

export enum EBacklogSessionRole {
  Worked = 'worked',
  Asked = 'asked',
  Found = 'found',
}

export type BacklogSessionRow = {
  sessionId: string
  title: string
  roles: readonly EBacklogSessionRole[]
}

export const backlogSessionsOf = (
  item: Pick<BacklogItemSummary, 'sessions'>,
): readonly BacklogSessionRow[] => {
  const rows = new Map<string, BacklogSessionRow>()
  for (const role of Object.values(EBacklogSessionRole)) {
    const link = item.sessions[role]
    if (link === null) continue
    const known = rows.get(link.sessionId)
    rows.set(link.sessionId, {
      sessionId: link.sessionId,
      title: link.title ?? 'Untitled session',
      roles: [...(known?.roles ?? []), role],
    })
  }
  return [...rows.values()]
}

export const sessionToOpenOf = (
  item: Pick<BacklogItemSummary, 'sessions' | 'decision'>,
): string | undefined => {
  const asked = item.decision?.answer === null ? item.sessions.asked?.sessionId : undefined
  return asked ?? backlogSessionsOf(item)[0]?.sessionId
}
