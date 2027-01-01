'use client'

import { useState } from 'react'

import {
  factoryDecisionsOf,
  factoryJobShippedPartialOf,
  factoryStatusOf,
  isRunningFactoryJob,
  isWaitingFactoryJob,
  withLiveRunStates,
} from '@dltech/atlas-client/factory'
import {
  EStatusKind,
  liveSessionStatesOf,
  scheduleSummaryOf,
  timezoneCityOf,
} from '@dltech/atlas-client/routines'
import { missingSourceOf } from '@dltech/atlas-core'
import type { FactoryListOutput, FactoryView } from '@dltech/atlas-protocol'

import { BacklogAddSheet, BacklogItemSheet } from '@/features/backlog/backlog-item-sheet'
import { BacklogRankedList } from '@/features/backlog/backlog-ranked'
import { useOpenedItem } from '@/features/backlog/use-opened-item'
import { DecisionsSection } from '@/features/routines/parts/decisions-section'
import { KpiSection } from '@/features/routines/parts/kpi-section'
import { PageHeading } from '@/features/routines/parts/page-heading'
import { RecentRuns } from '@/features/routines/parts/recent-runs'
import { ShippedList } from '@/features/routines/parts/shipped-list'
import { RunStatusCard } from '@/features/routines/parts/status-card'
import { useSessions } from '@/features/shell/use-sessions'
import { type CloudQuery, EQueryState } from '@/lib/use-cloud-query'

import { useRunJobNow } from './factory-actions'
import { FactoryDecisionsPending } from './factory-decisions-pending'
import { FactoryJobEditSheet } from './factory-job-edit-sheet'
import { FactorySkeleton } from './factory-states'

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
  const job = withLiveRunStates({ jobs: view.jobs, states: liveSessionStatesOf(sessions) }).find(
    (entry) => entry.routine.routineId === routineId,
  )
  if (job === undefined) return null

  const { routine } = job
  const decisions =
    list.state === EQueryState.Ready
      ? factoryDecisionsOf({ list: list.data, projectId, routineId })
      : null
  const shipped = view.shipped.filter((entry) => entry.routineId === routineId)
  const status = factoryStatusOf({
    jobs: [job],
    decisionCount: 0,
    shippedCount: 0,
    now,
    timeZone,
  })
  const alerting =
    status?.kind === EStatusKind.Failed ||
    status?.kind === EStatusKind.Waiting ||
    status?.kind === EStatusKind.Running
  const unfinished = isRunningFactoryJob(job) || isWaitingFactoryJob(job)
  const missing =
    routine.jobKind === undefined || routine.jobKind === null
      ? null
      : missingSourceOf({ kind: routine.jobKind, missing: view.missingSources })

  return (
    <>
      <PageHeading
        name={routine.name}
        scheduleLine={
          routine.enabled
            ? `${scheduleSummaryOf(routine.cron)} · ${timezoneCityOf(routine.timezone)}`
            : 'Paused'
        }
        runDisabled={starting || unfinished}
        onEdit={() => setEditing(true)}
        onRun={() => runNow(routineId)}
      />
      <FactoryDecisionsPending list={list} />
      {decisions === null ? null : (
        <DecisionsSection
          decisions={decisions}
          labelOf={() => routine.name}
          onOpenItem={(entry) => item.open(entry.number)}
        />
      )}
      {status !== null && alerting ? (
        <RunStatusCard
          status={status}
          nextRunWords={null}
          retrying={starting}
          retryLabel="Retry job"
          onRetry={runNow}
        />
      ) : null}
      <ShippedList
        title={sinceVisit ? 'Shipped since your last visit' : 'Shipped'}
        items={shipped}
        partial={factoryJobShippedPartialOf({
          loaded: view.shipped.length,
          total: view.shippedTotal,
        })}
        onOpenItem={(entry) => item.open(entry.number)}
      />
      <KpiSection
        kpis={routine.kpis ?? []}
        emptyWords="No readings yet. The job can track up to three KPIs."
      />
      <BacklogRankedList
        projectId={projectId}
        routineId={routineId}
        jobName={routine.name}
        showJob={false}
        onOpen={item.open}
        onAdd={item.add}
      />
      <RecentRuns
        routineId={routineId}
        lastRun={job.lastRun}
        now={now}
        timeZone={timeZone}
        skeleton={<FactorySkeleton />}
      />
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
