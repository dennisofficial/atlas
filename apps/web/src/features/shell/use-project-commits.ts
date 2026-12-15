'use client'

import { useCallback } from 'react'

import type { ProjectRecentCommits } from '@dltech/atlas-wire/web'

import { api, cloudCall } from '@/lib/api-client'
import { type CloudQuery, useCloudQuery } from '@/lib/use-cloud-query'

const fetchRecentCommits = async (projectId: string): Promise<ProjectRecentCommits> =>
  await cloudCall(api.projectResources.recentCommits.query({ projectId }))

export function useProjectCommits(projectId: string): CloudQuery<ProjectRecentCommits> {
  const load = useCallback(async () => await fetchRecentCommits(projectId), [projectId])
  return useCloudQuery({ key: `project-commits:${projectId}`, load, retry: 0 })
}
