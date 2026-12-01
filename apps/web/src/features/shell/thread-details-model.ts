import type { PrStateWire, WireThread } from '@dltech/atlas-wire/web'

import type { PullRequestEntry } from '@dltech/atlas-session-details'
import { currentBranchOf } from '@/features/threads/data/header-model'
import { statusIconOf, type RowView } from './row-status'
import { threadPullRequestsOf } from './thread-pull-requests'
import { EThreadStatus, threadStatusOf } from './thread-status'

export interface ThreadDetailsModel {
  status: EThreadStatus
  model: string | undefined
  branch: string | undefined
  pullRequests: PullRequestEntry[]
}

export function threadDetailsModelOf(args: {
  thread: WireThread
  view: RowView | undefined
  states: readonly PrStateWire[]
  family: readonly WireThread[]
}): ThreadDetailsModel {
  const { thread, view } = args
  if (view !== undefined) {
    return {
      status: statusIconOf(view) ?? EThreadStatus.Idle,
      model: view.model,
      branch: view.branch,
      pullRequests: view.pullRequest === undefined ? [] : [view.pullRequest],
    }
  }
  return {
    status: threadStatusOf(thread),
    model: thread.model?.ref,
    branch: currentBranchOf(thread),
    pullRequests: threadPullRequestsOf({
      thread,
      teammates: [],
      collapsed: false,
      states: args.states,
      family: args.family,
    }),
  }
}
