import { GITHUB_REPO_PATTERN } from '@dltech/atlas-core'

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

export function repoIdentityOf(repo: string): string | undefined {
  let path = repo.trim()
  if (path.includes('://')) {
    try {
      const url = new URL(path)
      if (
        url.hostname.toLowerCase() !== 'github.com' ||
        !['https:', 'http:', 'ssh:', 'git:'].includes(url.protocol)
      ) {
        return undefined
      }
      path = url.pathname.replace(/^\//, '')
    } catch {
      return undefined
    }
  } else {
    path = path.replace(/^(?:github\.com\/|git@github\.com:)/i, '')
  }
  path = path.replace(/\/+$/, '').replace(/\.git$/i, '')
  return GITHUB_REPO_PATTERN.test(path) ? path.toLowerCase() : undefined
}

export const pullRequestKeyOf = (pullRequest: { repo: string; number: number }): string =>
  `${repoIdentityOf(pullRequest.repo) ?? pullRequest.repo.toLowerCase()}#${pullRequest.number}`
