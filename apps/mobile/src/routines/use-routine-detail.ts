import type { ApiClient } from '@dltech/atlas-api-router'
import { ROUTINE_RECENT_RUN_LIMIT } from '@dltech/atlas-client/routines'
import type { Routine, RoutineRunRow, SessionSummary } from '@dltech/atlas-protocol'
import { useCallback, useMemo } from 'react'

import { loadSessions } from '../sessions/load-sessions'
import type { IProjectSummary } from '../sessions/session-groups'
import type { EResourceState } from '../settings/api-resource-state'
import { useApiResource } from '../settings/use-api-resource'
import { useRoutinesVersion } from './routine-changes'
import { type RoutinesApi, routinesApi } from './routines-api'

type RoutineDetailLoad = {
  routine: Routine
  projects: readonly IProjectSummary[]
  sessions: readonly SessionSummary[]
}

export type IRoutineDetailResource = {
  detail: RoutineDetailLoad | null
  runs: readonly RoutineRunRow[]
  state: EResourceState
  settled: number
  runsState: EResourceState
  runsLoaded: boolean
  client: RoutinesApi | null
  reload: () => void
}

export const useRoutineDetailResource = ({
  api,
  routineId,
}: {
  api: ApiClient | undefined
  routineId: string
}): IRoutineDetailResource => {
  const version = useRoutinesVersion()
  const client = useMemo(() => (api === undefined ? null : routinesApi({ api })), [api])
  const loadDetail = useCallback(async (): Promise<RoutineDetailLoad | null> => {
    if (client === null || api === undefined) return null
    const [routine, loaded] = await Promise.all([client.get({ routineId }), loadSessions({ api })])
    return { routine, projects: loaded.projects, sessions: loaded.sessions }
  }, [client, api, routineId])
  const loadRuns = useCallback(async (): Promise<RoutineRunRow[]> => {
    if (client === null) return []
    return client.runs({ routineId, limit: ROUTINE_RECENT_RUN_LIMIT })
  }, [client, routineId])
  const detail = useApiResource({ load: loadDetail, deps: [loadDetail, version] })
  const runs = useApiResource({ load: loadRuns, deps: [loadRuns, version] })
  const reloadDetail = detail.reload
  const reloadRuns = runs.reload
  const reload = useCallback(() => {
    reloadDetail()
    reloadRuns()
  }, [reloadDetail, reloadRuns])
  return {
    detail: detail.data,
    runs: runs.data ?? [],
    state: detail.state,
    settled: detail.settled,
    runsState: runs.state,
    runsLoaded: runs.data !== null,
    client,
    reload,
  }
}
