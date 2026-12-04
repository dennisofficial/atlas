import type { ApiClient } from '@dltech/atlas-api-router'
import type { Project } from '@dltech/atlas-wire/web'
import { useCallback } from 'react'

import type { EResourceState } from '../settings/api-resource-state'
import { useApiResource } from '../settings/use-api-resource'

export type IProjectsResource = {
  projects: Project[]
  state: EResourceState
  reload: () => void
}

export const useProjectsResource = ({ api }: { api: ApiClient | undefined }): IProjectsResource => {
  const load = useCallback(async () => (api === undefined ? [] : api.projects.list.query()), [api])
  const resource = useApiResource<Project[]>({ load, deps: [api] })
  return { projects: resource.data ?? [], state: resource.state, reload: resource.reload }
}
