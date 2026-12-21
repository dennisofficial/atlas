import { ERepoTracking, GITHUB_REPO_PATTERN } from './repo-vocabulary'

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

export type RepoTrackingWireEntry = {
  repoFullName: string
  tracking: ERepoTracking
  installUrl?: string | undefined
}

export type RepoCoverage = {
  repoFullName: string
  tracking: ERepoTracking
  installUrl: string | undefined
}

export type RepoTrackingIndex = {
  coverageOf: (repo: string) => RepoCoverage | undefined
  isPolled: (repo: string) => boolean
  installUrlOf: (repo: string) => string | undefined
}

export type RepoTrackingNotice = { repoFullName: string; installUrl: string }

export const emptyRepoTrackingIndex: RepoTrackingIndex = {
  coverageOf: () => undefined,
  isPolled: () => false,
  installUrlOf: () => undefined,
}

const coverageIndex = (entries: readonly RepoTrackingWireEntry[]): Map<string, RepoCoverage> => {
  const byRepo = new Map<string, RepoCoverage>()
  for (const entry of entries) {
    const key = repoIdentityOf(entry.repoFullName)
    if (key === undefined) continue
    byRepo.set(key, { repoFullName: key, tracking: entry.tracking, installUrl: entry.installUrl })
  }
  return byRepo
}

export const repoTrackingIndexOf = (
  entries: readonly RepoTrackingWireEntry[],
): RepoTrackingIndex => {
  const byRepo = coverageIndex(entries)
  const coverageOf = (repo: string): RepoCoverage | undefined => {
    const key = repoIdentityOf(repo)
    return key === undefined ? undefined : byRepo.get(key)
  }
  return {
    coverageOf,
    isPolled: (repo) => coverageOf(repo)?.tracking === ERepoTracking.Polled,
    installUrlOf: (repo) => coverageOf(repo)?.installUrl,
  }
}

export const pollingNoticeOf = (args: {
  repos: readonly string[]
  tracking: RepoTrackingIndex
}): RepoTrackingNotice | undefined => {
  for (const repo of args.repos) {
    const coverage = args.tracking.coverageOf(repo)
    if (coverage?.installUrl === undefined) continue
    return { repoFullName: coverage.repoFullName, installUrl: coverage.installUrl }
  }
  return undefined
}
