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
import { linkedItemTrackingEndOf } from './tracked-pull-requests'

const GITHUB: BacklogActor = { kind: EBacklogActor.Github }

const trackIn = async (args: {
  tx: ControlTx
  userId: string
  pullRequest: PrRef
  at: string
}): Promise<void> => {
  await args.tx.upsertTrackingTarget({
    userId: args.userId,
    kind: 'pull-request',
    repoFullName: args.pullRequest.repo,
    branch: '',
    prNumber: args.pullRequest.number,
    liveUntil: linkedItemTrackingEndOf(args.at),
  })
}

export const pullRequestLinkIn = async (args: {
  tx: ControlTx
  userId: string
  pullRequest: PrRef
  by: BacklogActor
  at: string
}): Promise<BacklogChange> => {
  const { tx, userId, by, at } = args
  const pullRequest = {
    repo: normalizedPrRepo(args.pullRequest.repo),
    number: args.pullRequest.number,
  }
  await tx.lockPullRequests(pullRequest.repo)
  const stored = await tx.readPullRequestState(pullRequest)
  const state =
    stored === undefined ? EBacklogPullRequestState.Open : backlogPullRequestStateOf(stored)
  await trackIn({ tx, userId, pullRequest, at })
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
  const userId = await tx.readProjectOwner({ projectId })
  if (userId === undefined) return
  await trackIn({ tx, userId, pullRequest, at })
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
  at: () => Promise<string>
}): Promise<void> => {
  const { tx, sessionId } = args
  const waiting = autoLinkTargetOf(await tx.backlogItemsHeldBy([sessionId]))
  if (waiting === undefined || waiting.claimedAt === null) return
  const since = waiting.claimedAt
  const [found, ...others] = await tx.openPullRequestsOfBranches({ sessionId, since })
  if (found === undefined || others.length > 0) return
  const pullRequest = { repo: normalizedPrRepo(found.repo), number: found.number }
  await tx.lockPullRequests(pullRequest.repo)
  const state = await tx.readPullRequestState(pullRequest)
  if (state === undefined) return
  if (backlogPullRequestStateOf(state) !== EBacklogPullRequestState.Open) return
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
  const linked = await tx.backlogItemsOfPullRequest(pullRequest)
  if (linked.length > 0) {
    await moveLinkedItemsIn({ tx, linked, pullRequest, state, at })
    return
  }
  const wasOpen =
    previousState !== null &&
    backlogPullRequestStateOf(previousState) === EBacklogPullRequestState.Open
  if (head === null || wasOpen || state !== EBacklogPullRequestState.Open) return
  const sessionIds = await tx.sessionsTrackingHead(head)
  const waiting = autoLinkTargetOf(await tx.backlogItemsHeldBy(sessionIds))
  if (waiting === undefined) return
  await linkWaitingItemIn({ tx, waiting, pullRequest, at })
}
