'use client'

import {
  type IScopeDirectory,
  type IScopeDirectoryGroup,
  type IScopeDirectoryProject,
  scopeDirectoryOf,
} from '@dltech/atlas-client/settings'
import { useMemo } from 'react'

import { useGroups } from '@/features/groups/data/use-groups'
import { fetchProjects } from '@/features/projects/data/projects-api'
import { useSessionUser } from '@/features/settings/session/use-session-identity'
import { PROJECTS_KEY } from '@/lib/cloud-keys'
import { EQueryState, useCloudQuery } from '@/lib/use-cloud-query'

const PERSONAL_FALLBACK_NAME = 'Personal'
const NO_ENTRIES: never[] = []

export type ScopeDirectoryState = {
  directory: IScopeDirectory
  projects: readonly IScopeDirectoryProject[]
}

export function useScopeDirectory(): ScopeDirectoryState {
  const { user } = useSessionUser()
  const groups = useGroups()
  const projects = useCloudQuery({ key: PROJECTS_KEY, load: fetchProjects })
  const groupList: readonly IScopeDirectoryGroup[] =
    groups.query.state === EQueryState.Ready ? groups.query.data : NO_ENTRIES
  const projectList: readonly IScopeDirectoryProject[] =
    projects.state === EQueryState.Ready ? projects.data : NO_ENTRIES
  const userName = user?.name ?? PERSONAL_FALLBACK_NAME
  return useMemo(
    () => ({
      directory: scopeDirectoryOf({ userName, groups: groupList, projects: projectList }),
      projects: projectList,
    }),
    [userName, groupList, projectList],
  )
}
