'use client'

import { useRouter, useSearchParams } from 'next/navigation'

import { PageFrame } from '@/features/routines/parts/page-frame'
import { EQueryState } from '@/lib/use-cloud-query'

import { useRoutines } from './data/routines-api'
import { RoutineCreateSheet } from './routine-create-sheet'
import { RoutineDetail } from './routine-detail'
import { RoutinePageFailure, RoutinePageLoading } from './routine-page-states'
import { RoutinesEmpty } from './routines-empty'

const ROUTINES_HREF = '/routines'
const NEW_ROUTINE_HREF = '/routines?new=1'
const CRUMBS = [{ label: 'Routines' }] as const

export function RoutinesIndexRoute() {
  const params = useSearchParams()
  const router = useRouter()
  const routines = useRoutines()
  const createOpen = params.get('new') === '1'
  const first = routines.data?.[0]

  const handleCreateOpenChange = (open: boolean) => {
    router.replace(open ? NEW_ROUTINE_HREF : ROUTINES_HREF)
  }

  const page = () => {
    if (routines.state === EQueryState.Failed) {
      return <RoutinePageFailure error={routines.error} onRetry={routines.reload} />
    }
    if (routines.state === EQueryState.Loading) return <RoutinePageLoading />
    if (first === undefined) {
      return (
        <PageFrame headingCrumb={false} crumbs={CRUMBS}>
          <RoutinesEmpty onCreate={() => handleCreateOpenChange(true)} />
        </PageFrame>
      )
    }
    return <RoutineDetail key={first.routineId} routine={first} />
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {page()}
      <RoutineCreateSheet
        open={createOpen}
        onOpenChange={handleCreateOpenChange}
        defaultProjectId={first?.projectId ?? ''}
      />
    </div>
  )
}
