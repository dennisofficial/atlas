import {
  emptyRepoTrackingIndex,
  repoTrackingIndexOf,
  type RepoTrackingIndex,
} from '@dltech/atlas-core'
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react'
import { AppState } from 'react-native'

import { useAuth } from '../auth/auth-provider'
import {
  identifyRepoTracker,
  loadRepoTracking,
  refreshRepoTracking,
  repoTrackingSnapshot,
  repoSpanOf,
  subscribeRepoTracking,
} from './repo-tracking-source'

export type RepoTrackingView = {
  tracking: RepoTrackingIndex
  refresh: () => void
}

export const useRepoTracking = ({ repos }: { repos: readonly string[] }): RepoTrackingView => {
  const { api, user } = useAuth()
  const identity = user?.id ?? null
  const span = useMemo(() => repoSpanOf(repos), [repos])
  const spanKey = span.join(',')
  const snapshot = useSyncExternalStore(
    subscribeRepoTracking,
    repoTrackingSnapshot,
    repoTrackingSnapshot,
  )
  const entries = snapshot.identity === identity ? snapshot.spans[spanKey] : undefined

  useEffect(() => {
    identifyRepoTracker(identity)
  }, [identity])

  useEffect(() => {
    if (api === undefined || span.length === 0) return
    void loadRepoTracking({ api, repos: span })
  }, [api, identity, spanKey])

  const refresh = useCallback(() => {
    if (api === undefined) return
    if (span.length > 0) void loadRepoTracking({ api, repos: span })
    void refreshRepoTracking({ api })
  }, [api, spanKey])

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh()
    })
    return () => subscription.remove()
  }, [refresh])

  return useMemo(
    () => ({
      tracking: entries === undefined ? emptyRepoTrackingIndex : repoTrackingIndexOf(entries),
      refresh,
    }),
    [entries, refresh],
  )
}
