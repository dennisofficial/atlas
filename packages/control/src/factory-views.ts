import {
  DEFAULT_OPEN_WORK_LIMIT,
  EBacklogState,
  EJobKind,
  JOB_TEMPLATES,
  jobInstructionsOf,
  missingDataSourcesOf,
  repositoryPoliciesOf,
} from '@dltech/atlas-core'
import type { BacklogItemSummary, FactoryJob, FactoryView } from '@dltech/atlas-protocol'

import { BACKLOG_LIST_LIMIT } from './backlog'
import { EBacklogOrder } from './backlog-port'
import { backlogNamesIn, backlogSummaryOf } from './backlog-views'
import type { FactoryProjectRow } from './factory-port'
import { personalMergePolicyIn, startingPoliciesOf } from './factory-project'
import { lastRunsIn, type RunContext } from './factory-run-states'
import type { ControlTx, RoutineRow } from './port'
import { routineKpisIn } from './routine-kpi-views'
import { routineOf } from './routine-service'
import type { StaleDigestView } from './session-digest-view'

export const SHIPPED_WINDOW_MS = 7 * 24 * 60 * 60 * 1000

const templateOrder: readonly EJobKind[] = [
  ...JOB_TEMPLATES.map((template) => template.kind),
  EJobKind.Custom,
]

const orderOf = (row: RoutineRow): number => templateOrder.indexOf(row.jobKind ?? EJobKind.Custom)

export const byTemplate = (left: RoutineRow, right: RoutineRow): number =>
  orderOf(left) - orderOf(right) || left.createdAt.localeCompare(right.createdAt)

export const scheduledAtOf = (args: {
  project: FactoryProjectRow
  row: RoutineRow
}): string | null =>
  args.project.factory?.enabled === true && args.row.enabled ? args.row.nextRunAt : null

const factoryJobsIn = async (
  args: RunContext & { tx: ControlTx; project: FactoryProjectRow },
): Promise<{ jobs: FactoryJob[]; stale: StaleDigestView[] }> => {
  const { tx, project } = args
  const rows = (await tx.listFactoryRoutines([project.projectId])).toSorted(byTemplate)
  const routineIds = rows.map((row) => row.routineId)
  const kpis = await routineKpisIn({ tx, routineIds })
  const { runs, stale } = await lastRunsIn({ ...args, routineIds })
  const jobs = rows.map((row) => ({
    routine: { ...routineOf(row), kpis: kpis.get(row.routineId) ?? [] },
    instructions: jobInstructionsOf({ kind: row.jobKind ?? EJobKind.Custom, prompt: row.prompt }),
    nextRunAt: scheduledAtOf({ project, row }),
    lastRun: runs.get(row.routineId) ?? null,
  }))
  return { jobs, stale }
}

const shippedFilterOf = (args: { projectId: string; since: string }) => ({
  projectId: args.projectId,
  states: [EBacklogState.Shipped],
  closedSince: args.since,
})

export const shippedCountIn = (args: {
  tx: ControlTx
  projectId: string
  since: string
}): Promise<number> => args.tx.countBacklogItems(shippedFilterOf(args))

export const shippedSinceIn = async (args: {
  tx: ControlTx
  projectId: string
  since: string
}): Promise<BacklogItemSummary[]> => {
  const { tx } = args
  const items = await tx.listBacklogItems({
    ...shippedFilterOf(args),
    order: EBacklogOrder.LastClosed,
    limit: BACKLOG_LIST_LIMIT,
  })
  const names = await backlogNamesIn({ tx, items })
  return items.map((item) => backlogSummaryOf({ names, item }))
}

export const factoryViewIn = async (
  args: RunContext & {
    tx: ControlTx
    userId: string
    project: FactoryProjectRow
    since: string
  },
): Promise<{ view: FactoryView; stale: StaleDigestView[] }> => {
  const { tx, userId, project, since } = args
  const { projectId, factory, repos } = project
  const settings = factory ?? {
    enabled: false,
    mergePolicies: startingPoliciesOf({
      repos,
      policy: await personalMergePolicyIn({ tx, userId }),
    }),
  }
  const names = await tx.readAccessNames({ userId, projectId })
  const { jobs, stale } = await factoryJobsIn(args)
  const view: FactoryView = {
    projectId,
    projectName: project.name,
    factory: factory === null ? null : { enabled: factory.enabled },
    repositories: repositoryPoliciesOf({ repos, settings }),
    openWorkLimit:
      factory === null ? (project.backlogLimit ?? DEFAULT_OPEN_WORK_LIMIT) : project.backlogLimit,
    jobs,
    shipped: await shippedSinceIn({ tx, projectId, since }),
    shippedTotal: await shippedCountIn({ tx, projectId, since }),
    missingSources: missingDataSourcesOf(names),
  }
  return { view, stale }
}
