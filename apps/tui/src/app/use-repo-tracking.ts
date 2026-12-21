import { useCallback, useRef } from 'react'

import { normalizedPrRepo } from '@dltech/atlas-core'

import {
  emptyRepoTracking,
  repoTrackingOf,
  type RepoTrackingEntry,
  type RepoTrackingLookup,
} from '../ui/thread-polling'
import type { SessionGithubApi } from './session-github-api'

export type RepoTrackingControl = {
  lookup: () => RepoTrackingLookup
  handleRepos: (repos: readonly string[]) => void
  dismiss: (repoFullName: string) => void
}

const canonicalRepos = (repos: readonly string[]): readonly string[] =>
  [...new Set(repos.map(normalizedPrRepo))].sort()

export function useRepoTracking(args: {
  api: () => Pick<SessionGithubApi, 'repoTracking' | 'dismissAppInstallNotice'> | null | undefined
  onCoverage: () => void
  onProblem: (reason: string) => void
}): RepoTrackingControl {
  const entries = useRef<readonly RepoTrackingEntry[] | null>(null)
  const asked = useRef<string | null>(null)
  const sequence = useRef(0)
  const argsRef = useRef(args)
  argsRef.current = args

  const lookup = useCallback(
    (): RepoTrackingLookup =>
      entries.current === null ? emptyRepoTracking : repoTrackingOf(entries.current),
    [],
  )

  const handleRepos = useCallback((repos: readonly string[]) => {
    const api = argsRef.current.api()
    if (api === null || api === undefined) return
    const canonical = canonicalRepos(repos)
    if (canonical.length === 0) return
    const span = canonical.join(' ')
    if (span === asked.current) return
    asked.current = span
    const current = sequence.current + 1
    sequence.current = current

    api.repoTracking(canonical).then(
      (repos) => {
        if (sequence.current !== current) return
        entries.current = repos
        argsRef.current.onCoverage()
      },
      () => {
        if (sequence.current !== current) return
        asked.current = null
        argsRef.current.onProblem('could not read which repositories are polled')
      },
    )
  }, [])

  const dismiss = useCallback((repoFullName: string) => {
    const api = argsRef.current.api()
    if (api === null || api === undefined) return
    const canonical = normalizedPrRepo(repoFullName)
    const before = entries.current
    if (before !== null) {
      entries.current = before.map((entry) =>
        normalizedPrRepo(entry.repoFullName) === canonical
          ? { repoFullName: entry.repoFullName, tracking: entry.tracking }
          : entry,
      )
    }
    argsRef.current.onCoverage()

    api.dismissAppInstallNotice(canonical).catch(() => {
      entries.current = before
      argsRef.current.onCoverage()
      argsRef.current.onProblem('could not dismiss the polling notice')
    })
  }, [])

  return { lookup, handleRepos, dismiss }
}
