'use client'

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@dltech/atlas-ui/components/sheet'
import type { FactoryJob } from '@dltech/atlas-protocol'

import { QueryGate } from '@/features/settings/data/shared/query-gate'

import { useFactoryRuns } from './data/factory-api'
import { RunList } from '@/features/routines/parts/run-list'
import { FactorySkeleton } from './factory-states'

function History({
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
  const query = useFactoryRuns({ projectId, jobs })
  return (
    <QueryGate query={query} label="the run history" skeleton={<FactorySkeleton />}>
      {(entries) => (
        <RunList
          lines={entries.map(({ routineId, jobName, run }) => ({
            run,
            jobName,
            lastRun: jobs.find((job) => job.routine.routineId === routineId)?.lastRun ?? null,
          }))}
          now={now}
          timeZone={timeZone}
        />
      )}
    </QueryGate>
  )
}

export function FactoryRunsSheet({
  open,
  onClose,
  ...history
}: {
  open: boolean
  onClose: () => void
  projectId: string
  jobs: readonly FactoryJob[]
  now: number
  timeZone: string
}) {
  return (
    <Sheet open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Run history</SheetTitle>
          <SheetDescription>The latest runs of every job, newest first.</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 text-sm">
          {open ? <History {...history} /> : null}
        </div>
      </SheetContent>
    </Sheet>
  )
}
