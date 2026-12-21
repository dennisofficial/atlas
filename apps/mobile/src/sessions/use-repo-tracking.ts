import {
  emptyRepoTrackingIndex,
  repoTrackingIndexOf,
  type RepoTrackingIndex,
  type RepoTrackingWireEntry,
} from '@dltech/atlas-session-details'
import { useCallback, useMemo } from 'react'

import { useAuth } from '../auth/auth-provider'
import { useApiResource } from '../settings/use-api-resource'
import { fetchRepoTracking, repoSpanOf, withoutDismissed } from './repo-tracking-source'

export const useRepoTracking = ({ repos }: { repos: readonly string[] }): RepoTrackingIndex => {
  const { api } = useAuth()
  const span = repoSpanOf(repos)
  const spanKey = span.join(',')
  const load = useCallback(
    async (): Promise<RepoTrackingWireEntry[]> =>
      api === undefined ? [] : fetchRepoTracking({ api, repos: span }),
    [api, spanKey],
  )
  const resource = useApiResource<RepoTrackingWireEntry[]>({ load, deps: [api, spanKey] })
  return useMemo(
    () =>
      resource.data === null
        ? emptyRepoTrackingIndex
        : repoTrackingIndexOf(withoutDismissed(resource.data)),
    [resource.data],
  )
}
