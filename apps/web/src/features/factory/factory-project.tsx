'use client'

import { History, Settings2 } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'

import {
  factoryDecisionsOf,
  factoryShippedPartialOf,
  factoryStatusOf,
  listedFactoryJobsOf,
  nextFactoryRunOf,
  withLiveRunStates,
} from '@dltech/atlas-client/factory'
import { liveSessionStatesOf, timeWordsOf } from '@dltech/atlas-client/routines'
import type { FactoryListOutput, FactoryView } from '@dltech/atlas-protocol'
import { Button } from '@dltech/atlas-ui/components/button'
import { NativeSelect, NativeSelectOption } from '@dltech/atlas-ui/components/native-select'
import { cn } from '@dltech/atlas-ui/lib/utils'

import { BacklogAddSheet, BacklogItemSheet } from '@/features/backlog/backlog-item-sheet'
import { BacklogRankedList } from '@/features/backlog/backlog-ranked'
import { useOpenedItem } from '@/features/backlog/use-opened-item'
import { DecisionsSection } from '@/features/routines/parts/decisions-section'
import { ShippedList } from '@/features/routines/parts/shipped-list'
import { RunStatusCard } from '@/features/routines/parts/status-card'
import { useSessions } from '@/features/shell/use-sessions'
import { type CloudQuery, EQueryState } from '@/lib/use-cloud-query'

import { useRunJobNow } from './factory-actions'
import { FactoryDecisionsPending } from './factory-decisions-pending'
import { factorySettingsHref } from './factory-href'
import { FactoryJobs } from './factory-jobs'
import { FactoryOffStatus } from './factory-off-status'
import { FactoryRunsSheet } from './factory-runs-sheet'
import { TOUCH_SELECT_CLASS } from './factory-touch'

const ALL_JOBS = 'all'

export function FactoryProjectActions({
  projectId,
  onRuns,
}: {
  projectId: string
  onRuns: () => void
}) {
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        aria-label="Run history"
        className="max-md:min-h-11 max-md:min-w-11"
        onClick={onRuns}
      >
        <History data-icon="inline-start" />
        <span className="hidden md:inline">Runs</span>
      </Button>
      <Button
        size="sm"
        variant="outline"
        aria-label="Factory settings"
        className="max-md:min-h-11 max-md:min-w-11"
        nativeButton={false}
        render={<Link href={factorySettingsHref(projectId)} />}
      >
        <Settings2 data-icon="inline-start" />
        <span className="hidden md:inline">Settings</span>
      </Button>
    </>
  )
}

export function FactoryProject({
  view,
  list,
  stale,
  sinceVisit,
  runsOpen,
  onRunsOpenChange,
  now,
  timeZone,
}: {
  view: FactoryView
  list: CloudQuery<FactoryListOutput>
  stale: boolean
  sinceVisit: boolean
  runsOpen: boolean
  onRunsOpenChange: (open: boolean) => void
  now: number
  timeZone: string
}) {
  const { projectId } = view
  const sessions = useSessions()
  const item = useOpenedItem()
  const { runNow, starting } = useRunJobNow()
  const [job, setJob] = useState(ALL_JOBS)
  const jobs = withLiveRunStates({ jobs: view.jobs, states: liveSessionStatesOf(sessions) })
  const off = view.factory?.enabled === false
  const decisions =
    list.state === EQueryState.Ready ? factoryDecisionsOf({ list: list.data, projectId }) : null
  const status = off
    ? null
    : factoryStatusOf({
        jobs,
        decisionCount: stale ? null : (decisions?.total ?? null),
        shippedCount: view.shippedTotal,
        now,
        timeZone,
      })
  const next = nextFactoryRunOf(jobs)
  const filterable = listedFactoryJobsOf(jobs)
  const chosen = filterable.find((entry) => entry.routine.routineId === job)

  return (
    <>
      <FactoryDecisionsPending list={list} />
      {decisions === null ? null : (
        <DecisionsSection
          decisions={decisions}
          labelOf={(entry) => entry.routineName ?? undefined}
          onOpenItem={(entry) => item.open(entry.number)}
        />
      )}
      {off ? <FactoryOffStatus onTurnOn={factorySettingsHref(projectId)} /> : null}
      {status === null ? null : (
        <RunStatusCard
          status={status}
          nextRunWords={next === null ? null : timeWordsOf({ iso: next, now, timeZone })}
          retrying={starting}
          retryLabel="Retry job"
          onRetry={runNow}
          onRuns={() => onRunsOpenChange(true)}
        />
      )}
      <ShippedList
        title={sinceVisit ? 'Shipped since your last visit' : 'Shipped'}
        items={view.shipped}
        partial={factoryShippedPartialOf({
          shown: view.shipped.length,
          total: view.shippedTotal,
        })}
        onOpenItem={(entry) => item.open(entry.number)}
      />
      <FactoryJobs projectId={projectId} jobs={jobs} now={now} timeZone={timeZone} />
      <BacklogRankedList
        projectId={projectId}
        routineId={chosen?.routine.routineId}
        jobName={chosen?.routine.name}
        showJob={chosen === undefined}
        onOpen={item.open}
        onAdd={item.add}
        onShowAll={() => setJob(ALL_JOBS)}
        filter={
          filterable.length === 0 ? null : (
            <NativeSelect
              size="sm"
              className={cn('max-w-44', TOUCH_SELECT_CLASS)}
              aria-label="Filter backlog by job"
              value={chosen === undefined ? ALL_JOBS : job}
              onChange={(event) => setJob(event.target.value)}
            >
              <NativeSelectOption value={ALL_JOBS}>All jobs</NativeSelectOption>
              {filterable.map(({ routine }) => (
                <NativeSelectOption key={routine.routineId} value={routine.routineId}>
                  {routine.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )
        }
      />
      <BacklogItemSheet projectId={projectId} number={item.opened} onClose={item.close} />
      <BacklogAddSheet
        projectId={projectId}
        routineId={chosen?.routine.routineId}
        open={item.adding}
        onClose={item.stopAdding}
      />
      <FactoryRunsSheet
        open={runsOpen}
        onClose={() => onRunsOpenChange(false)}
        projectId={projectId}
        jobs={view.jobs}
        now={now}
        timeZone={timeZone}
      />
    </>
  )
}
