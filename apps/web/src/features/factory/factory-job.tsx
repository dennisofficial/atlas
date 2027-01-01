'use client'

import { CalendarClock, Play } from 'lucide-react'
import { useState } from 'react'

import {
  decisionsWaitingWordsOf,
  EFactoryStatus,
  factoryStatusOf,
  isRunningFactoryJob,
  timezoneCityOf,
  withLiveRunStates,
} from '@dltech/atlas-client/factory'
import { ROUTINE_RECENT_RUN_LIMIT, scheduleSummaryOf } from '@dltech/atlas-client/routines'
import { missingSourceOf } from '@dltech/atlas-core'
import type { FactoryJob, FactoryListOutput, FactoryView } from '@dltech/atlas-protocol'
import { Button } from '@dltech/atlas-ui/components/button'

import { BacklogAddSheet, BacklogItemSheet } from '@/features/backlog/backlog-item-sheet'
import { BacklogRankedList } from '@/features/backlog/backlog-ranked'
import { useRoutineRuns } from '@/features/routines/data/routines-api'
import { QueryGate } from '@/features/settings/data/shared/query-gate'
import { useSessions } from '@/features/shell/use-sessions'
import type { CloudQuery } from '@/lib/use-cloud-query'

import { useOpenedItem, useRunJobNow } from './factory-actions'
import { DecisionsHeading, FactoryDecisionList } from './factory-decision-list'
import { FactoryDecisionsPending } from './factory-decisions-pending'
import { FactoryJobEditSheet } from './factory-job-edit-sheet'
import { FactoryJobKpis } from './factory-job-kpis'
import { FactoryRunList } from './factory-run-list'
import { FactoryShipped } from './factory-shipped'
import { FactorySkeleton } from './factory-states'
import { FactoryStatusCard } from './factory-status'

function RecentRuns({
  routineId,
  lastRun,
  now,
  timeZone,
}: {
  routineId: string
  lastRun: FactoryJob['lastRun']
  now: number
  timeZone: string
}) {
  const query = useRoutineRuns(routineId)
  return (
    <section aria-label="Recent runs" className="flex flex-col gap-1">
      <h2 className="font-medium">Recent runs</h2>
      <QueryGate query={query} label="the runs" skeleton={<FactorySkeleton />}>
        {(runs) => (
          <FactoryRunList
            lines={runs.slice(0, ROUTINE_RECENT_RUN_LIMIT).map((run) => ({ run, lastRun }))}
            now={now}
            timeZone={timeZone}
          />
        )}
      </QueryGate>
    </section>
  )
}

export function FactoryJobDetail({
  view,
  routineId,
  list,
  sinceVisit,
  onRemoved,
  now,
  timeZone,
}: {
  view: FactoryView
  routineId: string
  list: CloudQuery<FactoryListOutput>
  sinceVisit: boolean
  onRemoved: () => void
  now: number
  timeZone: string
}) {
  const { projectId } = view
  const sessions = useSessions()
  const item = useOpenedItem()
  const { runNow, starting } = useRunJobNow()
  const [editing, setEditing] = useState(false)
  const states = new Map(
    sessions.flatMap((session) =>
      session.status === undefined ? [] : [[session.sessionId, session.status.state] as const],
    ),
  )
  const job = withLiveRunStates({ jobs: view.jobs, states }).find(
    (entry) => entry.routine.routineId === routineId,
  )
  if (job === undefined) return null

  const { routine } = job
  const decisions = (list.data?.decisions ?? []).filter(
    (entry) => entry.projectId === projectId && entry.routineId === routineId,
  )
  const shipped = view.shipped.filter((entry) => entry.routineId === routineId)
  const status = factoryStatusOf({
    jobs: [job],
    decisionCount: 0,
    shippedCount: 0,
    now,
    timeZone,
  })
  const alerting = status?.kind === EFactoryStatus.Failed || status?.kind === EFactoryStatus.Running
  const missing =
    routine.jobKind === undefined || routine.jobKind === null
      ? null
      : missingSourceOf({ kind: routine.jobKind, missing: view.missingSources })

  return (
    <>
      <section className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-xl font-medium tracking-tight wrap-anywhere">{routine.name}</h1>
          <p className="flex items-center gap-1.5 text-[13px] text-foreground/75">
            <CalendarClock aria-hidden className="size-4 shrink-0" />
            {routine.enabled
              ? `${scheduleSummaryOf(routine.cron)} · ${timezoneCityOf(routine.timezone)}`
              : 'Paused'}
          </p>
        </div>
        <div className="flex items-center gap-2 max-sm:w-full">
          <Button variant="outline" className="max-md:min-h-11" onClick={() => setEditing(true)}>
            Edit
          </Button>
          <Button
            variant="outline"
            className="max-md:min-h-11"
            disabled={starting || isRunningFactoryJob(job)}
            onClick={() => runNow(routineId)}
          >
            <Play data-icon="inline-start" />
            Run now
          </Button>
        </div>
      </section>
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
              label: routine.name,
            }))}
          />
        </section>
      )}
      {status !== null && alerting ? (
        <FactoryStatusCard
          status={status}
          nextRunWords={null}
          retrying={starting}
          onRetry={runNow}
        />
      ) : null}
      <FactoryShipped
        items={shipped}
        total={shipped.length}
        sinceVisit={sinceVisit}
        onOpenItem={(entry) => item.open(entry.number)}
      />
      <FactoryJobKpis kpis={routine.kpis ?? []} />
      <BacklogRankedList
        projectId={projectId}
        routineId={routineId}
        jobName={routine.name}
        showJob={false}
        onOpen={item.open}
        onAdd={item.add}
      />
      <RecentRuns routineId={routineId} lastRun={job.lastRun} now={now} timeZone={timeZone} />
      <BacklogItemSheet projectId={projectId} number={item.opened} onClose={item.close} />
      <BacklogAddSheet
        projectId={projectId}
        routineId={routineId}
        open={item.adding}
        onClose={item.stopAdding}
      />
      <FactoryJobEditSheet
        open={editing}
        onClose={() => setEditing(false)}
        job={job}
        missing={missing}
        onRemoved={onRemoved}
      />
    </>
  )
}
