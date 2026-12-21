import { ERepoTracking, type RepoTrackingIndex } from '@dltech/atlas-core'

import type { PullRequestEntry } from './pull-request-entry'

export const withPolledCoverage = (args: {
  entries: readonly PullRequestEntry[]
  tracking: RepoTrackingIndex
}): PullRequestEntry[] =>
  args.entries.map((entry) => {
    const coverage = args.tracking.coverageOf(entry.repo)
    if (coverage === undefined) return entry
    const polled = coverage.tracking === ERepoTracking.Polled
    if (entry.polled === polled) return entry
    return { ...entry, polled }
  })
