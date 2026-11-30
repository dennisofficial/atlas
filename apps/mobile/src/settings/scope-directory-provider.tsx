import {
  type IScopeDirectory,
  type IScopeDirectoryProject,
  scopeDirectoryOf,
} from '@dltech/atlas-client/settings'
import { createContext, type ReactNode, useContext, useEffect, useMemo } from 'react'

import { useAuth } from '../auth/auth-provider'
import { useGroupsData } from '../groups/use-groups'

const PERSONAL_FALLBACK_NAME = 'Personal'

export type IScopeDirectoryValue = {
  directory: IScopeDirectory
  projects: readonly IScopeDirectoryProject[]
  loaded: boolean
  reload: () => void
}

const ScopeDirectoryContext = createContext<IScopeDirectoryValue | undefined>(undefined)

export const ScopeDirectoryProvider = ({ children }: { children: ReactNode }) => {
  const { api, user } = useAuth()
  const { data, reload } = useGroupsData({ api })
  const userName = user?.name ?? PERSONAL_FALLBACK_NAME
  const value = useMemo<IScopeDirectoryValue>(() => {
    const groups = data?.groups ?? []
    const projects = data?.projects ?? []
    return {
      directory: scopeDirectoryOf({ userName, groups, projects }),
      projects,
      loaded: data !== null,
      reload,
    }
  }, [data, userName, reload])
  return <ScopeDirectoryContext.Provider value={value}>{children}</ScopeDirectoryContext.Provider>
}

export const useScopeDirectory = ({
  refresh = false,
}: {
  refresh?: boolean
} = {}): IScopeDirectoryValue => {
  const value = useContext(ScopeDirectoryContext)
  if (value === undefined) {
    throw new Error('useScopeDirectory must be used inside ScopeDirectoryProvider')
  }
  const { loaded, reload } = value
  useEffect(() => {
    if (refresh && loaded) reload()
  }, [])
  return value
}
