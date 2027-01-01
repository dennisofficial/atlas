import { withLiveRunStates } from '@dltech/atlas-client/factory'
import type { FactoryView, SessionSummary } from '@dltech/atlas-protocol'
import type { ESessionStatus } from '@dltech/atlas-core'
import { useMemo } from 'react'

import { useAuth } from '../auth/auth-provider'
import { useRoutineRunWatch } from '../routines/use-routine-run-watch'
import { useFactoryClient } from './use-factory-client'
import { useFactoryResource } from './use-factory-resource'
import { useFactoryVisit } from './use-factory-visit'

const NO_SESSIONS: readonly SessionSummary[] = []

const liveStatesOf = (sessions: readonly SessionSummary[]): ReadonlyMap<string, ESessionStatus> =>
  new Map(
    sessions.flatMap(({ sessionId, status }) =>
      status?.state === undefined ? [] : [[sessionId, status.state] as const],
    ),
  )

export const useFactoryView = (projectId: string) => {
  const client = useFactoryClient()
  const { api } = useAuth()
  const visit = useFactoryVisit(projectId)
  const load = useMemo(() => {
    if (client === null || visit === null) return null
    return () => client.read({ projectId, since: visit.since })
  }, [client, visit, projectId])
  const factory = useFactoryResource(load)
  const { data } = factory
  const routines = useMemo(() => data?.jobs.map((job) => job.routine) ?? null, [data])
  const live = useRoutineRunWatch({ api, routines })
  const sessions = live ?? NO_SESSIONS
  const view: FactoryView | null = useMemo(() => {
    if (data === null) return null
    const jobs = withLiveRunStates({ jobs: data.jobs, states: liveStatesOf(sessions) })
    return { ...data, jobs: [...jobs] }
  }, [data, sessions])
  return { ...factory, client, view, sessions, since: visit?.since ?? null }
}
