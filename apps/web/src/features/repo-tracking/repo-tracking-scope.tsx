'use client'

import { createContext, useContext, type ReactNode } from 'react'

import { emptyRepoTrackingIndex, type RepoTrackingIndex } from '@dltech/atlas-session-details'

const RepoTrackingContext = createContext<RepoTrackingIndex>(emptyRepoTrackingIndex)

export function RepoTrackingScope({
  tracking,
  children,
}: {
  tracking: RepoTrackingIndex
  children: ReactNode
}) {
  return <RepoTrackingContext.Provider value={tracking}>{children}</RepoTrackingContext.Provider>
}

export function useRepoTracking(): RepoTrackingIndex {
  return useContext(RepoTrackingContext)
}
