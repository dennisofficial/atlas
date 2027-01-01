'use client'

import { EQueryState } from '@/lib/use-cloud-query'
import { useRouteParam } from '@/lib/route-param'

import { useRoutines } from './data/routines-api'
import { RoutineDetail } from './routine-detail'
import { RoutineGone, RoutinePageFailure, RoutinePageLoading } from './routine-page-states'

export function RoutineDetailRoute() {
  const routineId = useRouteParam('routineId')
  const routines = useRoutines()
  const page = () => {
    if (routines.state === EQueryState.Failed) {
      return <RoutinePageFailure error={routines.error} onRetry={routines.reload} />
    }
    if (routines.state === EQueryState.Loading) return <RoutinePageLoading />
    const routine = routines.data.find((candidate) => candidate.routineId === routineId)
    if (routine === undefined) return <RoutineGone />
    return <RoutineDetail key={routine.routineId} routine={routine} />
  }
  return <div className="flex h-full min-h-0 flex-col">{page()}</div>
}
