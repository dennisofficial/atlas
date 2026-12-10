'use client'

import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo } from 'react'

import type { Project } from '@dltech/atlas-wire/web'

import { fetchProjects } from '@/features/projects/data/projects-api'
import { ESidebarSource, markSidebarReady } from '@/lib/analytics/app-load'
import { isFromEarlierPage } from '@/lib/cloud-cache'
import { PROJECTS_KEY } from '@/lib/cloud-keys'
import { EQueryState, type CloudQuery, useCloudQuery } from '@/lib/use-cloud-query'

import type { ProjectThreads, ShellThreads } from './thread-partition'
import { useSessions } from './use-sessions'
import { mergeSessions } from './session-rows'

const entriesOf = (projects: readonly Project[]): ProjectThreads[] => [
  ...projects.map((project) => ({ project, sessions: [] })),
  { project: null, sessions: [] },
]

export function useShellEntries(): CloudQuery<ShellThreads> {
  const client = useQueryClient()
  const sessions = useSessions()
  const projects = useCloudQuery({ key: PROJECTS_KEY, load: fetchProjects })
  const entries = useMemo(
    () => mergeSessions({ entries: entriesOf(projects.data ?? []), sessions }),
    [projects.data, sessions],
  )
  const ready = projects.state === EQueryState.Ready
  useEffect(() => {
    if (!ready) return
    const updatedAt = client.getQueryState([PROJECTS_KEY])?.dataUpdatedAt ?? 0
    const cached = isFromEarlierPage({ updatedAt, pageStartedAt: performance.timeOrigin })
    markSidebarReady({ source: cached ? ESidebarSource.Cache : ESidebarSource.Network })
  }, [ready, client])
  if (projects.state === EQueryState.Failed) {
    return {
      state: EQueryState.Failed,
      data: undefined,
      error: projects.error,
      reload: projects.reload,
    }
  }
  if (!ready) {
    return {
      state: EQueryState.Loading,
      data: undefined,
      error: undefined,
      reload: projects.reload,
    }
  }
  return {
    state: EQueryState.Ready,
    data: { entries, counts: null },
    error: undefined,
    reload: projects.reload,
  }
}
