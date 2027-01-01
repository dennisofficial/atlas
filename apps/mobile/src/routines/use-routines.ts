import type { ApiClient } from '@dltech/atlas-api-router'
import type { Routine, SessionSummary } from '@dltech/atlas-protocol'
import { useCallback, useMemo } from 'react'

import { loadSessions } from '../sessions/load-sessions'
import type { IProjectSummary } from '../sessions/session-groups'
import type { EResourceState } from '../settings/api-resource-state'
import { useApiResource } from '../settings/use-api-resource'
import { useRoutinesVersion } from './routine-changes'
import { type RoutinesApi, routinesApi } from './routines-api'

type RoutinesLoad = {
  routines: Routine[]
  projects: readonly IProjectSummary[]
  sessions: readonly SessionSummary[]
}

export type IRoutinesResource = RoutinesLoad & {
  client: RoutinesApi | null
  state: EResourceState
  settled: number
  loaded: Routine[] | null
  reload: () => void
}

const EMPTY: RoutinesLoad = { routines: [], projects: [], sessions: [] }

export const useRoutinesResource = ({ api }: { api: ApiClient | undefined }): IRoutinesResource => {
  const version = useRoutinesVersion()
  const client = useMemo(() => (api === undefined ? null : routinesApi({ api })), [api])
  const load = useCallback(async (): Promise<RoutinesLoad> => {
    if (client === null || api === undefined) return EMPTY
    const [routines, loaded] = await Promise.all([client.list(), loadSessions({ api })])
    return { routines, projects: loaded.projects, sessions: loaded.sessions }
  }, [client, api])
  const resource = useApiResource<RoutinesLoad>({ load, deps: [client, version] })
  return {
    ...(resource.data ?? EMPTY),
    client,
    state: resource.state,
    settled: resource.settled,
    loaded: resource.data?.routines ?? null,
    reload: resource.reload,
  }
}
