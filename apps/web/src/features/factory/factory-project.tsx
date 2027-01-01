'use client'

import { History, Settings2 } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'

import {
  decisionsWaitingWordsOf,
  factoryStatusOf,
  factoryTimeWordsOf,
  listedFactoryJobsOf,
  nextFactoryRunOf,
  withLiveRunStates,
} from '@dltech/atlas-client/factory'
import type { FactoryListOutput, FactoryView } from '@dltech/atlas-protocol'
import { Button } from '@dltech/atlas-ui/components/button'
import { NativeSelect, NativeSelectOption } from '@dltech/atlas-ui/components/native-select'
import { cn } from '@dltech/atlas-ui/lib/utils'

import { BacklogAddSheet, BacklogItemSheet } from '@/features/backlog/backlog-item-sheet'
import { BacklogRankedList } from '@/features/backlog/backlog-ranked'
import { useSessions } from '@/features/shell/use-sessions'
import { type CloudQuery, EQueryState } from '@/lib/use-cloud-query'

import { useOpenedItem, useRunJobNow } from './factory-actions'
import { DecisionsHeading, FactoryDecisionList } from './factory-decision-list'
import { FactoryDecisionsPending } from './factory-decisions-pending'
import { factorySettingsHref } from './factory-href'
import { FactoryJobs } from './factory-jobs'
import { FactoryRunsSheet } from './factory-runs-sheet'
import { FactoryShipped } from './factory-shipped'
import { FactoryOffStatus, FactoryStatusCard } from './factory-status'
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
  sinceVisit,
  runsOpen,
  onRunsOpenChange,
  now,
  timeZone,
}: {
  view: FactoryView
  list: CloudQuery<FactoryListOutput>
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
  const states = new Map(
    sessions.flatMap((session) =>
      session.status === undefined ? [] : [[session.sessionId, session.status.state] as const],
    ),
  )
  const jobs = withLiveRunStates({ jobs: view.jobs, states })
  const off = view.factory?.enabled === false
  const decisions = (list.data?.decisions ?? []).filter((entry) => entry.projectId === projectId)
  const status = off
    ? null
    : factoryStatusOf({
        jobs,
        decisionCount: list.state === EQueryState.Ready ? decisions.length : null,
        shippedCount: view.shipped.length,
        now,
        timeZone,
      })
  const next = nextFactoryRunOf(jobs)
  const filterable = listedFactoryJobsOf(jobs)
  const chosen = filterable.find((entry) => entry.routine.routineId === job)

  return (
    <>
      <FactoryDecisionsPending list={list} />
      {decisions.length === 0 ? null : (
        <section aria-label="Decisions" className="flex flex-col gap-3">
          <DecisionsHeading
            count={decisions.length}
            title={decisionsWaitingWordsOf(decisions.length)}
          />
          <FactoryDecisionList
            startsOpen
            onOpenItem={(entry) => item.open(entry.number)}
            entries={decisions.map((entry) => ({
              item: entry,
              eyebrow: undefined,
              label: entry.routineName ?? undefined,
            }))}
          />
        </section>
      )}
      {off ? <FactoryOffStatus onTurnOn={factorySettingsHref(projectId)} /> : null}
      {status === null ? null : (
        <FactoryStatusCard
          status={status}
          nextRunWords={next === null ? null : factoryTimeWordsOf({ iso: next, now, timeZone })}
          retrying={starting}
          onRetry={runNow}
          onRuns={() => onRunsOpenChange(true)}
        />
      )}
      <FactoryShipped
        items={view.shipped}
        total={view.shipped.length}
        sinceVisit={sinceVisit}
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
