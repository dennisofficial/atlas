import {
  pullRequestChecksTallyOf,
  pullRequestHasConflicts,
  pullRequestIsSettled,
  type PullRequestChecksTally,
  type PullRequestFacts,
} from '@dltech/atlas-plugin-github/core'

import type { PullRequestEntry } from './pull-request-entry'

export type ChecksTally = PullRequestChecksTally

export const pullRequestFactsOf = (entry: PullRequestEntry): PullRequestFacts => ({
  state: entry.state,
  checksState: entry.checksState,
  mergeable: entry.mergeable,
  mergeQueued: entry.mergeQueued,
  autoMerge: entry.autoMerge,
  checks: {
    running: entry.checksRunning,
    passed: entry.checksPassed,
    failed: entry.checksFailed,
    expected: entry.checksExpected,
  },
})

export const entryHasConflicts = (entry: PullRequestEntry): boolean =>
  pullRequestHasConflicts(pullRequestFactsOf(entry))

export const entryIsSettled = (entry: PullRequestEntry): boolean =>
  pullRequestIsSettled(pullRequestFactsOf(entry))

export function checksTallyOf(entry: PullRequestEntry): ChecksTally | undefined {
  return pullRequestChecksTallyOf(pullRequestFactsOf(entry))
}
