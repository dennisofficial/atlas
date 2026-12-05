import {
  emptyProjectDraft,
  type ProjectDraft,
  type ProjectDraftPatch,
} from '@dltech/atlas-client/settings'
import type { GithubRepoSummary, Project } from '@dltech/atlas-wire/web'
import { createContext, type ReactNode, useCallback, useContext, useState } from 'react'

import { useAuth } from '../auth/auth-provider'
import type { EResourceState } from '../settings/api-resource-state'
import { useApiResource } from '../settings/use-api-resource'
import { useProjectsResource } from './use-projects'

export type GithubReposResource = {
  repos: readonly GithubRepoSummary[] | null
  state: EResourceState
  reload: () => void
}

type NewProjectContextValue = {
  draft: ProjectDraft
  patch: ProjectDraftPatch
  projects: readonly Project[]
  projectsState: EResourceState
  reloadProjects: () => void
  github: GithubReposResource
}

const NewProjectContext = createContext<NewProjectContextValue | null>(null)

export const NewProjectProvider = ({ children }: { children: ReactNode }) => {
  const { api } = useAuth()
  const [draft, setDraft] = useState<ProjectDraft>(() => emptyProjectDraft())
  const patch: ProjectDraftPatch = useCallback(
    (changes) => setDraft((current) => ({ ...current, ...changes })),
    [],
  )
  const projectList = useProjectsResource({ api })
  const github = useApiResource({
    load: async () => {
      if (api === undefined) return null
      const connection = await api.github.get.query()
      return connection.connected ? api.githubRepos.list.query() : null
    },
    deps: [api],
  })
  return (
    <NewProjectContext.Provider
      value={{
        draft,
        patch,
        projects: projectList.projects,
        projectsState: projectList.state,
        reloadProjects: projectList.reload,
        github: { repos: github.data, state: github.state, reload: github.reload },
      }}
    >
      {children}
    </NewProjectContext.Provider>
  )
}

export const useNewProject = (): NewProjectContextValue => {
  const value = useContext(NewProjectContext)
  if (value === null) throw new Error('useNewProject needs a NewProjectProvider')
  return value
}
