import { createContext, useContext, useMemo, type ReactNode } from 'react'

import { POLLED_REPOS, type PolledRepo } from './fixtures/repo-tracking'

export interface RepoTrackingView {
  noticeOf: (projectId: string) => PolledRepo | undefined
  isPolled: (projectId: string) => boolean
}

const NO_TRACKING: RepoTrackingView = {
  noticeOf: () => undefined,
  isPolled: () => false,
}

export function repoTrackingViewOf({ polled }: { polled: boolean }): RepoTrackingView {
  const repos = polled ? POLLED_REPOS : []
  return {
    noticeOf: (projectId) => repos.find((repo) => repo.projectId === projectId),
    isPolled: (projectId) => repos.some((repo) => repo.projectId === projectId),
  }
}

const RepoTrackingContext = createContext<RepoTrackingView>(NO_TRACKING)

export function RepoTrackingScope({ polled, children }: { polled: boolean; children: ReactNode }) {
  const tracking = useMemo(() => repoTrackingViewOf({ polled }), [polled])
  return <RepoTrackingContext.Provider value={tracking}>{children}</RepoTrackingContext.Provider>
}

export function useRepoTracking(): RepoTrackingView {
  return useContext(RepoTrackingContext)
}
