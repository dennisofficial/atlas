import { mergedFactoryRunsOf } from '@dltech/atlas-client/factory'
import { routineRunDetailOf } from '@dltech/atlas-client/routines'
import type { FactoryJob, RoutineRunRow, SessionSummary } from '@dltech/atlas-protocol'
import { useCallback, useMemo } from 'react'

import { useRoutinesVersion } from '../../routines/routine-changes'
import { EResourceState } from '../../settings/api-resource-state'
import { useApiResource } from '../../settings/use-api-resource'
import type { FactoryApi } from '../factory-api'
import type { TFactoryRunLine } from './factory-run-row'

type TJobRuns = { routineId: string; name: string; runs: readonly RoutineRunRow[] }

export const useFactoryRuns = ({
  client,
  jobs,
  sessions,
  perJob,
  limit,
}: {
  client: FactoryApi | null
  jobs: readonly FactoryJob[] | null
  sessions: readonly SessionSummary[]
  perJob: number
  limit: number
}) => {
  const version = useRoutinesVersion()
  const wanted = jobs === null ? null : JSON.stringify(jobs.map((job) => job.routine.routineId))
  const load = useCallback(async (): Promise<TJobRuns[] | null> => {
    if (client === null || wanted === null) return null
    const ids: string[] = JSON.parse(wanted)
    return Promise.all(
      ids.map(async (routineId) => ({
        routineId,
        name: '',
        runs: await client.routines.runs({ routineId, limit: perJob }),
      })),
    )
  }, [client, wanted, perJob])
  const held = useApiResource({ load, deps: [load, version] })

  const runs: TFactoryRunLine[] | null = useMemo(() => {
    if (held.data === null || jobs === null) return null
    const named = held.data.map((entry) => ({
      ...entry,
      name: jobs.find((job) => job.routine.routineId === entry.routineId)?.routine.name ?? 'Job',
    }))
    return mergedFactoryRunsOf({ jobs: named, limit }).map(({ routineId, jobName, run }) => {
      const lastRun = jobs.find((job) => job.routine.routineId === routineId)?.lastRun ?? null
      return {
        runId: run.runId,
        at: run.at,
        sessionId: run.sessionId,
        jobName,
        ...routineRunDetailOf({ run, lastRun, sessions }),
      }
    })
  }, [held.data, jobs, sessions, limit])

  return { runs, failed: held.state === EResourceState.Failed, reload: held.reload }
}
