import {
  DEFAULT_OPEN_WORK_LIMIT,
  EBacklogState,
  EJobKind,
  JOB_TEMPLATES,
  jobInstructionsOf,
  missingDataSourcesOf,
  repositoryPoliciesOf,
} from '@dltech/atlas-core'
import type {
  BacklogItemSummary,
  FactoryJob,
  FactoryRun,
  FactoryView,
} from '@dltech/atlas-protocol'

import { BACKLOG_LIST_LIMIT } from './backlog'
import { EBacklogOrder } from './backlog-port'
import { backlogNamesIn, backlogSummaryOf } from './backlog-views'
import type { FactoryProjectRow } from './factory-port'
import { personalMergePolicyIn, startingPoliciesOf } from './factory-project'
import type { ControlTx, RoutineRow, RoutineRunRow } from './port'
import { routineKpisIn } from './routine-kpi-views'
import { routineOf } from './routine-service'

export const SHIPPED_WINDOW_MS = 7 * 24 * 60 * 60 * 1000

const templateOrder: readonly EJobKind[] = [
  ...JOB_TEMPLATES.map((template) => template.kind),
  EJobKind.Custom,
]

const orderOf = (row: RoutineRow): number => templateOrder.indexOf(row.jobKind ?? EJobKind.Custom)

const byTemplate = (left: RoutineRow, right: RoutineRow): number =>
  orderOf(left) - orderOf(right) || left.createdAt.localeCompare(right.createdAt)

const lastRunOf = (run: RoutineRunRow | undefined): FactoryRun | null => {
  if (run === undefined) return null
  const { id, at, outcome, reason, sessionId } = run
  return { runId: id, at, outcome, reason, sessionId, state: null }
}

export const factoryJobsIn = async (args: {
  tx: ControlTx
  project: FactoryProjectRow
}): Promise<FactoryJob[]> => {
  const { tx, project } = args
  const rows = (await tx.listProjectRoutines(project.projectId))
    .filter((row) => row.jobKind !== null)
    .toSorted(byTemplate)
  const kpis = await routineKpisIn({ tx, routineIds: rows.map((row) => row.routineId) })
  const jobs: FactoryJob[] = []
  for (const row of rows) {
    const scheduled = project.factory?.enabled === true && row.enabled
    jobs.push({
      routine: { ...routineOf(row), kpis: kpis.get(row.routineId) ?? [] },
      instructions: jobInstructionsOf({ kind: row.jobKind ?? EJobKind.Custom, prompt: row.prompt }),
      nextRunAt: scheduled ? row.nextRunAt : null,
      lastRun: lastRunOf(await tx.latestRoutineRun(row.routineId)),
    })
  }
  return jobs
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

export const factoryViewIn = async (args: {
  tx: ControlTx
  userId: string
  project: FactoryProjectRow
  since: string
}): Promise<FactoryView> => {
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
  return {
    projectId,
    projectName: project.name,
    factory: factory === null ? null : { enabled: factory.enabled },
    repositories: repositoryPoliciesOf({ repos, settings }),
    openWorkLimit:
      factory === null ? (project.backlogLimit ?? DEFAULT_OPEN_WORK_LIMIT) : project.backlogLimit,
    jobs: await factoryJobsIn({ tx, project }),
    shipped: await shippedSinceIn({ tx, projectId, since }),
    shippedTotal: await shippedCountIn({ tx, projectId, since }),
    missingSources: missingDataSourcesOf(names),
  }
}
