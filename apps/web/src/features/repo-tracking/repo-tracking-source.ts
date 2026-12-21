'use client'

import { useQuery, type QueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'

import {
  emptyRepoTrackingIndex,
  repoIdentityOf,
  repoTrackingIndexOf,
  type RepoTrackingIndex,
  type RepoTrackingWireEntry,
} from '@dltech/atlas-core'
import type { GithubRepoTrackingEntry } from '@dltech/atlas-wire/web'

import { api, cloudCall } from '@/lib/api-client'

export const REPO_TRACKING_KEY = 'github-repo-tracking'

export const repoSpanOf = (repos: readonly string[]): string[] =>
  [...new Set(repos.map((repo) => repoIdentityOf(repo)))]
    .filter((repo): repo is string => repo !== undefined)
    .sort()

export const fetchRepoTracking = async (
  repos: readonly string[],
): Promise<GithubRepoTrackingEntry[]> =>
  (await cloudCall(api.github.repoTracking.query({ repos: [...repos] }))).repos

const forRepo = (
  entries: readonly RepoTrackingWireEntry[],
  repo: string,
  change: (entry: RepoTrackingWireEntry) => RepoTrackingWireEntry,
): RepoTrackingWireEntry[] =>
  entries.map((entry) => (repoIdentityOf(entry.repoFullName) === repo ? change(entry) : entry))

const withoutInstallUrl = (
  entries: readonly RepoTrackingWireEntry[],
  repo: string,
): RepoTrackingWireEntry[] => forRepo(entries, repo, ({ installUrl: _drop, ...entry }) => entry)

const hideInstallUrl = async (args: {
  queryClient: QueryClient
  repo: string
}): Promise<() => void> => {
  await args.queryClient.cancelQueries({ queryKey: [REPO_TRACKING_KEY] })
  const restorable: Array<{ queryKey: readonly unknown[]; installUrl: string }> = []
  for (const query of args.queryClient.getQueryCache().findAll({ queryKey: [REPO_TRACKING_KEY] })) {
    const entries = query.state.data as RepoTrackingWireEntry[] | undefined
    if (!Array.isArray(entries)) continue
    const installUrl = entries.find(
      (entry) => repoIdentityOf(entry.repoFullName) === args.repo,
    )?.installUrl
    if (installUrl === undefined) continue
    restorable.push({ queryKey: query.queryKey, installUrl })
    args.queryClient.setQueryData(query.queryKey, withoutInstallUrl(entries, args.repo))
  }
  return () => {
    for (const { queryKey, installUrl } of restorable) {
      args.queryClient.setQueryData<RepoTrackingWireEntry[]>(queryKey, (entries) =>
        entries === undefined
          ? entries
          : forRepo(entries, args.repo, (entry) => ({ ...entry, installUrl })),
      )
    }
  }
}

export const dismissAppInstallNotice = async (args: {
  queryClient: QueryClient
  repoFullName: string
}): Promise<void> => {
  const repo = repoSpanOf([args.repoFullName])[0] ?? args.repoFullName
  const rollback = await hideInstallUrl({ queryClient: args.queryClient, repo })
  try {
    await cloudCall(api.github.dismissAppInstallNotice.mutate({ repoFullName: repo }))
  } catch (error) {
    rollback()
    throw error
  }
  void args.queryClient.invalidateQueries({ queryKey: [REPO_TRACKING_KEY] })
}

export function useRepoCoverage({ repos }: { repos: readonly string[] }): RepoTrackingIndex {
  const span = useMemo(() => repoSpanOf(repos), [repos])
  const query = useQuery({
    queryKey: [REPO_TRACKING_KEY, span],
    queryFn: () => fetchRepoTracking(span),
    enabled: span.length > 0,
  })
  return useMemo(
    () => (query.data === undefined ? emptyRepoTrackingIndex : repoTrackingIndexOf(query.data)),
    [query.data],
  )
}
