import type { ControlTx, PrChecks, TrackedPullRequestRow } from './port'

export type ControlPullRequestState = {
  title: string
  state: string
  headSha: string
  checks: PrChecks
  mergeable: boolean | null
  mergeQueued: boolean
  autoMerge: boolean
  updatedAt: string
}

export type ControlPullRequest = {
  repo: string
  number: number
  url: string
  branch: string
  state: ControlPullRequestState
}

const pullRequestOf = (row: TrackedPullRequestRow): ControlPullRequest => ({
  repo: row.repo,
  number: row.number,
  url: row.url,
  branch: row.branch,
  state: {
    title: row.state.title,
    state: row.state.state,
    headSha: row.state.headSha,
    checks: row.state.checks,
    mergeable: row.state.mergeable,
    mergeQueued: row.state.mergeQueued,
    autoMerge: row.state.autoMerge,
    updatedAt: row.state.updatedAt,
  },
})

export const trackedPullRequestsOf = async (args: {
  tx: ControlTx
  sessionId: string
}): Promise<ControlPullRequest[]> => {
  const rows = await args.tx.readTrackedPullRequests([args.sessionId])
  return rows.map(pullRequestOf)
}
