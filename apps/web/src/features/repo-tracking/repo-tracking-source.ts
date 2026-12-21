'use client'

import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'

import {
  emptyRepoTrackingIndex,
  repoIdentityOf,
  repoTrackingIndexOf,
  type RepoTrackingIndex,
  type RepoTrackingWireEntry,
} from '@dltech/atlas-session-details'
import type { GithubRepoTrackingEntry } from '@dltech/atlas-wire/web'

import { api, cloudCall } from '@/lib/api-client'

export const REPO_TRACKING_KEY = 'github-repo-tracking'

const dismissedThisSession = new Set<string>()

export const repoSpanOf = (repos: readonly string[]): string[] =>
  [...new Set(repos.map((repo) => repoIdentityOf(repo)))]
    .filter((repo): repo is string => repo !== undefined)
    .sort()

export const fetchRepoTracking = async (
  repos: readonly string[],
): Promise<GithubRepoTrackingEntry[]> =>
  (await cloudCall(api.github.repoTracking.query({ repos: [...repos] }))).repos

export const dismissAppInstallNotice = async (repoFullName: string): Promise<void> => {
  const key = repoSpanOf([repoFullName])[0]
  await cloudCall(api.github.dismissAppInstallNotice.mutate({ repoFullName: key ?? repoFullName }))
  if (key !== undefined) dismissedThisSession.add(key)
}

export const resetDismissedPollingNoticesForTests = (): void => dismissedThisSession.clear()

const withoutDismissed = (entries: readonly RepoTrackingWireEntry[]): RepoTrackingWireEntry[] =>
  entries.map((entry) => {
    const key = repoIdentityOf(entry.repoFullName)
    return key !== undefined && dismissedThisSession.has(key)
      ? { ...entry, installUrl: undefined }
      : entry
  })

export function useRepoCoverage({ repos }: { repos: readonly string[] }): RepoTrackingIndex {
  const span = useMemo(() => repoSpanOf(repos), [repos])
  const query = useQuery({
    queryKey: [REPO_TRACKING_KEY, span],
    queryFn: () => fetchRepoTracking(span),
    enabled: span.length > 0,
  })
  return useMemo(
    () =>
      query.data === undefined
        ? emptyRepoTrackingIndex
        : repoTrackingIndexOf(withoutDismissed(query.data)),
    [query.data],
  )
}
