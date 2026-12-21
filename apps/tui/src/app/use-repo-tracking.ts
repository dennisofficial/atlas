import { useCallback, useMemo, useRef } from 'react'

import {
  emptyRepoTrackingIndex,
  normalizedPrRepo,
  repoIdentityOf,
  repoTrackingIndexOf,
  type RepoTrackingIndex,
  type RepoTrackingWireEntry,
} from '@dltech/atlas-core'

import type { SessionGithubApi } from './session-github-api'

export type RepoTrackingControl = {
  lookup: () => RepoTrackingIndex
  handleRepos: (repos: readonly string[]) => void
  dismiss: (repoFullName: string) => void
  refresh: () => void
}

type TrackingApi = Pick<SessionGithubApi, 'repoTracking' | 'dismissAppInstallNotice'>

const canonicalRepos = (repos: readonly string[]): readonly string[] =>
  [...new Set(repos.map(repoIdentityOf))]
    .filter((repo): repo is string => repo !== undefined)
    .sort()

const withoutDismissedInstallUrls = (
  entries: readonly RepoTrackingWireEntry[],
  dismissed: ReadonlySet<string>,
): readonly RepoTrackingWireEntry[] => {
  if (dismissed.size === 0) return entries
  return entries.map((entry) => {
    if (entry.installUrl === undefined) return entry
    return dismissed.has(normalizedPrRepo(entry.repoFullName))
      ? { ...entry, installUrl: undefined }
      : entry
  })
}

export function useRepoTracking(args: {
  api: () => TrackingApi | null | undefined
  onCoverage: () => void
  onProblem: (reason: string) => void
}): RepoTrackingControl {
  const entries = useRef<readonly RepoTrackingWireEntry[] | null>(null)
  const dismissed = useRef<ReadonlySet<string>>(new Set())
  const asked = useRef<string>('')
  const client = useRef<TrackingApi | null>(null)
  const requests = useRef(new Map<string, number>())
  const sequence = useRef(0)
  const generation = useRef(0)
  const argsRef = useRef(args)
  argsRef.current = args

  const syncClient = useCallback((): void => {
    const api = argsRef.current.api() ?? null
    if (api === client.current) return
    client.current = api
    generation.current += 1
    entries.current = null
    dismissed.current = new Set()
    asked.current = ''
    requests.current.clear()
  }, [])

  const request = useCallback((span: readonly string[], fresh: boolean): void => {
    const api = argsRef.current.api()
    if (api === null || api === undefined || span.length === 0) return
    const key = span.join(' ')
    if (!fresh && requests.current.has(key)) return
    const token = sequence.current + 1
    sequence.current = token
    requests.current.set(key, token)

    api.repoTracking([...span]).then(
      (repos) => {
        if (requests.current.get(key) !== token) return
        requests.current.delete(key)
        if (api !== client.current) return
        if (key !== asked.current) return
        entries.current = withoutDismissedInstallUrls(repos, dismissed.current)
        argsRef.current.onCoverage()
      },
      () => {
        if (requests.current.get(key) !== token) return
        requests.current.delete(key)
        argsRef.current.onProblem('could not read which repositories are polled')
      },
    )
  }, [])

  const lookup = useCallback((): RepoTrackingIndex => {
    const api = argsRef.current.api() ?? null
    if (api !== client.current) return emptyRepoTrackingIndex
    return entries.current === null ? emptyRepoTrackingIndex : repoTrackingIndexOf(entries.current)
  }, [])

  const handleRepos = useCallback(
    (repos: readonly string[]): void => {
      syncClient()
      const canonical = canonicalRepos(repos)
      if (canonical.length === 0) return
      const span = canonical.join(' ')
      if (span === asked.current) return
      asked.current = span
      request(canonical, false)
    },
    [request, syncClient],
  )

  const refresh = useCallback((): void => {
    syncClient()
    if (asked.current.length === 0) return
    request(asked.current.split(' '), false)
  }, [request, syncClient])

  const dismiss = useCallback(
    (repoFullName: string): void => {
      syncClient()
      const api = argsRef.current.api()
      if (api === null || api === undefined) return
      const owner = generation.current
      const canonical = normalizedPrRepo(repoFullName)
      const before = entries.current?.find(
        (entry) => normalizedPrRepo(entry.repoFullName) === canonical,
      )

      dismissed.current = new Set(dismissed.current).add(canonical)

      if (before !== undefined && entries.current !== null) {
        entries.current = withoutDismissedInstallUrls(entries.current, dismissed.current)
        argsRef.current.onCoverage()
      }

      api.dismissAppInstallNotice(canonical).then(
        () => {
          if (generation.current !== owner) return
          if (asked.current.length === 0) return
          request(asked.current.split(' '), true)
        },
        () => {
          if (generation.current !== owner) return
          const next = new Set(dismissed.current)
          next.delete(canonical)
          dismissed.current = next
          if (before !== undefined) {
            entries.current = (entries.current ?? []).map((entry) =>
              normalizedPrRepo(entry.repoFullName) === canonical ? before : entry,
            )
            argsRef.current.onCoverage()
          }
          argsRef.current.onProblem('could not dismiss the polling notice')
        },
      )
    },
    [request, syncClient],
  )

  return useMemo(
    () => ({ lookup, handleRepos, dismiss, refresh }),
    [lookup, handleRepos, dismiss, refresh],
  )
}
