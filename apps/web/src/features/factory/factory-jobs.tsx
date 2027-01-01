import { ChevronRight } from 'lucide-react'
import Link from 'next/link'

import {
  factoryJobNoteOf,
  headlineKpiOf,
  isFailedFactoryJob,
  isRunningFactoryJob,
  isWaitingFactoryJob,
  listedFactoryJobsOf,
} from '@dltech/atlas-client/factory'
import { ERoutineRunState, ROUTINE_RUN_WORD } from '@dltech/atlas-client/routines'
import type { FactoryJob } from '@dltech/atlas-protocol'

import { factoryJobHref } from './factory-href'
import { KpiReading } from '@/features/routines/parts/kpi-reading'

const stateWordOf = (job: FactoryJob): string | null => {
  if (isRunningFactoryJob(job)) return 'Running'
  return isFailedFactoryJob(job) ? 'Failed' : null
}

export function FactoryJobs({
  projectId,
  jobs,
  now,
  timeZone,
}: {
  projectId: string
  jobs: readonly FactoryJob[]
  now: number
  timeZone: string
}) {
  const listed = listedFactoryJobsOf(jobs)
  const measured = listed.some((job) => (headlineKpiOf(job)?.points.length ?? 0) > 1)
  return (
    <section aria-label="Jobs" className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-medium">Jobs</h2>
        {measured ? (
          <span className="text-xs text-foreground/70">Change from previous reading</span>
        ) : null}
      </div>
      {listed.length === 0 ? (
        <p className="text-foreground/75">No jobs yet. Add one in the factory settings.</p>
      ) : (
        <ul className="divide-y divide-border/80">
          {listed.map((job) => {
            const { routineId, name } = job.routine
            const state = stateWordOf(job)
            const waiting = isWaitingFactoryJob(job)
            return (
              <li key={routineId}>
                <Link
                  href={factoryJobHref({ projectId, routineId })}
                  className="flex min-h-12 w-full items-center justify-between gap-2 rounded-md py-2 outline-hidden hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-baseline sm:gap-4">
                    <span className="shrink-0 wrap-anywhere sm:w-32">{name}</span>
                    <span className="min-w-0 text-[13px] text-foreground/70 wrap-anywhere">
                      {factoryJobNoteOf({ job, now, timeZone })}
                      {state === null ? null : <span className="sr-only">. {state}</span>}
                    </span>
                    {waiting ? (
                      <span className="shrink-0 text-[13px] text-warning">
                        {ROUTINE_RUN_WORD[ERoutineRunState.Waiting]}
                      </span>
                    ) : null}
                  </span>
                  <KpiReading kpi={headlineKpiOf(job)} />
                  <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
