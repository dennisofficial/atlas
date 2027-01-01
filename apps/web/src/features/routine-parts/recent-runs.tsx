'use client'

import type { ReactNode } from 'react'

import { ROUTINE_RECENT_RUN_LIMIT } from '@dltech/atlas-client/routines'
import type { FactoryRun } from '@dltech/atlas-protocol'

import { useRoutineRuns } from '@/features/routines/data/routines-api'
import { QueryGate } from '@/features/settings/data/shared/query-gate'

import { RunList } from './run-list'

export function RecentRuns({
  routineId,
  lastRun,
  now,
  timeZone,
  skeleton,
}: {
  routineId: string
  lastRun: FactoryRun | null
  now: number
  timeZone: string
  skeleton: ReactNode
}) {
  const query = useRoutineRuns(routineId)
  return (
    <section aria-label="Recent runs" className="flex flex-col gap-1">
      <h2 className="font-medium">Recent runs</h2>
      <QueryGate query={query} label="the runs" skeleton={skeleton}>
        {(runs) => (
          <RunList
            lines={runs.slice(0, ROUTINE_RECENT_RUN_LIMIT).map((run) => ({ run, lastRun }))}
            now={now}
            timeZone={timeZone}
          />
        )}
      </QueryGate>
    </section>
  )
}
