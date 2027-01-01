'use client'

import {
  routineHeadlineOf,
  routinePageStatusOf,
  routineFactsOf,
  routineShippedOf,
} from '@dltech/atlas-client/routines'
import { backlogGroupsOf, EBacklogGroup } from '@dltech/atlas-client/backlog'
import type { Routine } from '@dltech/atlas-protocol'
import { useState } from 'react'

import { BacklogAddSheet, BacklogItemSheet } from '@/features/backlog/backlog-item-sheet'
import { BacklogListSkeleton } from '@/features/backlog/backlog-list-parts'
import { BacklogRankedList } from '@/features/backlog/backlog-ranked'
import { useOpenBacklog, useShippedBacklog } from '@/features/backlog/data/backlog-api'
import { useOpenedItem } from '@/features/backlog/use-opened-item'
import { fetchProjects } from '@/features/projects/data/projects-api'
import { DecisionsSection } from '@/features/routines/parts/decisions-section'
import { KpiSection } from '@/features/routines/parts/kpi-section'
import { PageFrame } from '@/features/routines/parts/page-frame'
import { PageHeading } from '@/features/routines/parts/page-heading'
import { isOlderApi } from '@/features/routines/parts/page-states'
import { RecentRuns } from '@/features/routines/parts/recent-runs'
import { ShippedList } from '@/features/routines/parts/shipped-list'
import { StaleNotice } from '@/features/routines/parts/stale-notice'
import { RunStatusCard } from '@/features/routines/parts/status-card'
import { useVisitSince } from '@/features/routines/parts/use-visit-since'
import { LoadFailed } from '@/features/settings/data/shared/query-gate'
import { useClock } from '@/features/shell/use-clock'
import { useSessions } from '@/features/shell/use-sessions'
import { useModelPicker } from '@/features/threads/data/use-model-picker'
import { PROJECTS_KEY } from '@/lib/cloud-keys'
import { EQueryState, useCloudQuery } from '@/lib/use-cloud-query'

import { useRoutineRuns, useRoutines } from './data/routines-api'
import { RoutineCreateSheet } from './routine-create-sheet'
import { RoutinePromptDetails } from './routine-prompt-details'
import { useRoutineActions } from './use-routine-actions'

const visitKeyOf = (routineId: string): string => `atlas:routine-visit:${routineId}`

export function RoutineDetail({ routine }: { routine: Routine }) {
  const { projectId, routineId } = routine
  const now = useClock()
  const sessions = useSessions()
  const routines = useRoutines()
  const runs = useRoutineRuns(routineId)
  const open = useOpenBacklog({ projectId, routineId, search: '' })
  const shippedQuery = useShippedBacklog({ projectId, routineId })
  const since = useVisitSince(visitKeyOf(routineId))
  const models = useModelPicker()
  const projects = useCloudQuery({ key: PROJECTS_KEY, load: fetchProjects })
  const item = useOpenedItem()
  const actions = useRoutineActions(routine)
  const [editing, setEditing] = useState(false)

  const projectName =
    projects.data?.find((project) => project.id === projectId)?.name ??
    (projects.state === EQueryState.Loading ? '' : projectId)
  const status = routinePageStatusOf({ routine, runs: runs.data ?? [], sessions, now })
  const decisions =
    backlogGroupsOf(open.data?.items ?? []).find(({ group }) => group === EBacklogGroup.Decisions)
      ?.items ?? []
  const shipped = routineShippedOf({
    items: shippedQuery.data?.items ?? [],
    total: shippedQuery.data?.total ?? 0,
    since,
    now,
  })

  return (
    <>
      <PageFrame
        headingCrumb={false}
        crumbs={[{ label: projectName === '' ? 'Routines' : `Routines · ${projectName}` }]}
      >
        <StaleNotice queries={[routines, runs, shippedQuery]} />
        <PageHeading
          name={routine.name}
          scheduleLine={routineHeadlineOf({ routine, now })}
          runDisabled={actions.starting}
          onEdit={() => setEditing(true)}
          onRun={actions.runNow}
        />
        <DecisionsSection
          decisions={{ entries: decisions, total: decisions.length, partial: null }}
          labelOf={() => routine.name}
          onOpenItem={(entry) => item.open(entry.number)}
        />
        {status === null ? null : (
          <RunStatusCard
            status={status}
            nextRunWords={null}
            retrying={actions.starting}
            retryLabel="Retry run"
            onRetry={actions.runNow}
            onResume={actions.resume}
            onEdit={() => setEditing(true)}
          />
        )}
        {shippedQuery.state === EQueryState.Failed && !isOlderApi(shippedQuery.error) ? (
          <LoadFailed
            label="what shipped"
            message={shippedQuery.error.message}
            onRetry={shippedQuery.reload}
          />
        ) : null}
        <ShippedList
          title={shipped.title}
          items={shipped.items}
          partial={shipped.note}
          onOpenItem={(entry) => item.open(entry.number)}
        />
        <KpiSection
          kpis={routine.kpis}
          emptyWords="No readings yet. The routine can track up to three KPIs."
          showTargets
          onRemove={actions.removeKpi}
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
          lastRun={null}
          now={now}
          timeZone={routine.timezone}
          skeleton={<BacklogListSkeleton />}
        />
        <RoutinePromptDetails
          facts={routineFactsOf({ routine, projectName, models: models.options.models, now })}
          prompt={routine.prompt}
        />
      </PageFrame>
      <BacklogItemSheet projectId={projectId} number={item.opened} onClose={item.close} />
      <BacklogAddSheet
        projectId={projectId}
        routineId={routineId}
        open={item.adding}
        onClose={item.stopAdding}
      />
      <RoutineCreateSheet open={editing} onOpenChange={setEditing} routine={routine} />
    </>
  )
}
