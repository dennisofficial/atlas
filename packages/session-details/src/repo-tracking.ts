import { ERepoTracking } from '@dltech/atlas-core'

import { repoIdentityOf, type PullRequestEntry } from './pull-request-entry'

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
}): { repoFullName: string; installUrl: string } | undefined => {
  for (const repo of args.repos) {
    const coverage = args.tracking.coverageOf(repo)
    if (coverage?.installUrl === undefined) continue
    return { repoFullName: coverage.repoFullName, installUrl: coverage.installUrl }
  }
  return undefined
}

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
