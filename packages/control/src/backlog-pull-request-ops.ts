import {
  autoLinkTargetOf,
  type BacklogActor,
  type BacklogChange,
  type BacklogItem,
  backlogPullRequestStateOf,
  EBacklogActor,
  EBacklogChange,
  EBacklogPullRequestState,
  normalizedPrRepo,
  stepBacklogItem,
} from '@dltech/atlas-core'

import { writeStepIn } from './backlog-tx-helpers'
import type { ControlTx, PrHead, PrRef } from './port'

const GITHUB: BacklogActor = { kind: EBacklogActor.Github }

export const pullRequestLinkIn = async (args: {
  tx: ControlTx
  pullRequest: PrRef
  by: BacklogActor
}): Promise<BacklogChange> => {
  const { tx, by } = args
  const pullRequest = {
    repo: normalizedPrRepo(args.pullRequest.repo),
    number: args.pullRequest.number,
  }
  await tx.lockPullRequests(pullRequest.repo)
  const stored = await tx.readPullRequestState(pullRequest)
  const state =
    stored === undefined ? EBacklogPullRequestState.Open : backlogPullRequestStateOf(stored)
  if (by.kind === EBacklogActor.Session) {
    await tx.insertSessionPullRequests([{ sessionId: by.sessionId, ...pullRequest }])
  }
  return { type: EBacklogChange.LinkPullRequest, pullRequest: { ...pullRequest, state } }
}

const linkWaitingItemIn = async (args: {
  tx: ControlTx
  waiting: BacklogItem
  pullRequest: PrRef
  at: string
}): Promise<void> => {
  const { tx, waiting, pullRequest, at } = args
  const { projectId, number, sessionId } = waiting
  await tx.lockBacklog(projectId)
  const before = await tx.readBacklogItem({ projectId, number })
  if (before === undefined || before.sessionId !== sessionId) return
  if (autoLinkTargetOf([before]) === undefined) return
  const step = stepBacklogItem({
    item: before,
    change: {
      type: EBacklogChange.LinkPullRequest,
      pullRequest: { ...pullRequest, state: EBacklogPullRequestState.Open },
    },
    by: GITHUB,
    at,
  })
  if (!step.ok) return
  await writeStepIn({ tx, before, item: step.item, entries: step.entries })
}

export const linkPullRequestOfBranchesIn = async (args: {
  tx: ControlTx
  sessionId: string
  heads: readonly PrHead[]
  at: () => Promise<string>
}): Promise<void> => {
  const { tx, sessionId, heads } = args
  const waiting = autoLinkTargetOf(await tx.backlogItemsHeldBy([sessionId]))
  if (waiting === undefined || waiting.claimedAt === null) return
  await tx.lockPullRequestHeads(heads)
  const since = waiting.claimedAt
  const [found, ...others] = await tx.openPullRequestsOfBranches({ sessionId, since })
  if (found === undefined || others.length > 0) return
  const pullRequest = { repo: normalizedPrRepo(found.repo), number: found.number }
  if ((await tx.backlogItemsOfPullRequest(pullRequest)).length > 0) return
  await linkWaitingItemIn({ tx, waiting, pullRequest, at: await args.at() })
}

const moveLinkedItemsIn = async (args: {
  tx: ControlTx
  linked: readonly BacklogItem[]
  pullRequest: PrRef
  state: EBacklogPullRequestState
  at: string
}): Promise<void> => {
  const { tx, linked, pullRequest, state, at } = args
  const behind = linked.filter((item) => item.pullRequest?.state !== state)
  if (behind.length === 0) return
  const projectIds = [...new Set(behind.map((item) => item.projectId))].sort()
  for (const projectId of projectIds) await tx.lockBacklog(projectId)
  for (const before of await tx.backlogItemsOfPullRequest(pullRequest)) {
    if (!projectIds.includes(before.projectId)) continue
    const change = { type: EBacklogChange.PullRequestMoved as const, state }
    const step = stepBacklogItem({ item: before, change, by: GITHUB, at })
    if (!step.ok) continue
    await writeStepIn({ tx, before, item: step.item, entries: step.entries })
  }
}

export const followPullRequestIn = async (args: {
  tx: ControlTx
  pullRequest: PrRef & { state: string; head: PrHead | null }
  previousState: string | null
  at: string
}): Promise<void> => {
  const { tx, previousState, at } = args
  const { head, number } = args.pullRequest
  const pullRequest = { repo: normalizedPrRepo(args.pullRequest.repo), number }
  const state = backlogPullRequestStateOf(args.pullRequest.state)
  if (previousState !== null && backlogPullRequestStateOf(previousState) === state) return
  if (head !== null) await tx.lockPullRequestHeads([head])
  const linked = await tx.backlogItemsOfPullRequest(pullRequest)
  if (linked.length > 0) {
    await moveLinkedItemsIn({ tx, linked, pullRequest, state, at })
    return
  }
  if (head === null || state !== EBacklogPullRequestState.Open) return
  const sessionIds = await tx.sessionsTrackingHead(head)
  const waiting = autoLinkTargetOf(await tx.backlogItemsHeldBy(sessionIds))
  if (waiting === undefined) return
  await linkWaitingItemIn({ tx, waiting, pullRequest, at })
}
