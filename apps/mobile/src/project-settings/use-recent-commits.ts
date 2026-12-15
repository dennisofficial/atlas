import type { ApiClient } from '@dltech/atlas-api-router'
import type { ProjectRecentCommits } from '@dltech/atlas-wire/web'
import { useCallback } from 'react'

import { EResourceState } from '../settings/api-resource-state'
import { useApiResource } from '../settings/use-api-resource'

export type IRecentCommitsResource = {
  commits: ProjectRecentCommits['commits']
  url: string | null
  loaded: boolean
  failed: boolean
  reload: () => void
}

export const loadRecentCommits = async ({
  api,
  projectId,
}: {
  api: ApiClient
  projectId: string
}): Promise<ProjectRecentCommits> => api.projectResources.recentCommits.query({ projectId })

const EMPTY: ProjectRecentCommits = { commits: [], url: null }

export const useRecentCommits = ({
  api,
  projectId,
}: {
  api: ApiClient | undefined
  projectId: string
}): IRecentCommitsResource => {
  const load = useCallback(
    async () => (api === undefined ? EMPTY : loadRecentCommits({ api, projectId })),
    [api, projectId],
  )
  const resource = useApiResource<ProjectRecentCommits>({ load, deps: [api, projectId] })
  return {
    commits: resource.data?.commits ?? [],
    url: resource.data?.url ?? null,
    loaded: resource.state === EResourceState.Ready,
    failed: resource.state === EResourceState.Failed,
    reload: resource.reload,
  }
}
