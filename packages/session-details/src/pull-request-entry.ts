import { repoIdentityOf } from '@dltech/atlas-core'

export type PullRequestEntry = {
  repo: string
  number: number
  url: string
  branch: string
  state: string | undefined
  title?: string | undefined
  checksRunning: number | undefined
  checksPassed: number | undefined
  checksFailed: number | undefined
  checksExpected: number | undefined
  checksState: string | undefined
  mergeable: boolean | null | undefined
  mergeQueued?: boolean | undefined
  autoMerge?: boolean | undefined
  polled?: boolean | undefined
  current: boolean
  via: { threadId: string; title: string | null } | undefined
}

export const pullRequestKeyOf = (pullRequest: { repo: string; number: number }): string =>
  `${repoIdentityOf(pullRequest.repo) ?? pullRequest.repo.toLowerCase()}#${pullRequest.number}`
