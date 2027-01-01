import { ESessionStatus } from '@dltech/atlas-core'
import type {
  FactoryFailedJob,
  FactoryListOutput,
  FactoryProjectSummary,
  FactoryRun,
} from '@dltech/atlas-protocol'

import { backlogNamesIn, backlogSummaryOf } from './backlog-views'
import type { FactoryProjectRow } from './factory-port'
import { lastRunsIn, type RunContext } from './factory-run-states'
import { byTemplate, scheduledAtOf } from './factory-views'
import type { ControlTx, RoutineRow } from './port'
import type { StaleDigestView } from './session-digest-view'

export const FACTORY_DECISIONS_LIMIT = 50

const FAILED_STATES: ReadonlySet<ESessionStatus> = new Set([
  ESessionStatus.Failed,
  ESessionStatus.StartFailed,
  ESessionStatus.SetupFailed,
])

const failedJobOf = (args: {
  row: RoutineRow
  lastRun: FactoryRun | undefined
}): FactoryFailedJob[] => {
  const { row, lastRun } = args
  if (lastRun === undefined) return []
  const failed =
    lastRun.outcome === 'failed' || (lastRun.state !== null && FAILED_STATES.has(lastRun.state))
  if (!failed) return []
  const { at, reason, sessionId } = lastRun
  return [{ routineId: row.routineId, name: row.name, at, reason, sessionId }]
}

const runsOfProject = (args: {
  project: FactoryProjectRow
  rows: readonly RoutineRow[]
  runs: ReadonlyMap<string, FactoryRun>
}): Pick<FactoryProjectSummary, 'nextRunAt' | 'failedJobs'> => {
  const { project, runs } = args
  const rows = args.rows.filter((row) => row.projectId === project.projectId).toSorted(byTemplate)
  const due = rows.flatMap((row) => scheduledAtOf({ project, row }) ?? []).toSorted()
  return {
    nextRunAt: due[0] ?? null,
    failedJobs: rows.flatMap((row) => failedJobOf({ row, lastRun: runs.get(row.routineId) })),
  }
}

export const factoryOverviewIn = async (
  args: RunContext & { tx: ControlTx; userId: string; since: string },
): Promise<{ output: FactoryListOutput; stale: StaleDigestView[] }> => {
  const { tx, userId, since } = args
  const projects = await tx.readOwnedFactoryProjects(userId)
  const projectIds = projects.flatMap((project) =>
    project.factory === null ? [] : [project.projectId],
  )
  const counts = await tx.factoryBacklogCounts({ projectIds, shippedSince: since })
  const items = await tx.oldestBacklogDecisions({ projectIds, limit: FACTORY_DECISIONS_LIMIT })
  const names = await backlogNamesIn({ tx, items })
  const rows = await tx.listFactoryRoutines(projectIds)
  const routineIds = rows.map((row) => row.routineId)
  const { runs, stale } = await lastRunsIn({ ...args, routineIds })
  const nameOf = new Map(projects.map((project) => [project.projectId, project.name]))

  const output: FactoryListOutput = {
    projects: projects.map((project) => {
      const { projectId, factory } = project
      const held = counts.get(projectId)
      return {
        projectId,
        projectName: project.name,
        factory: factory === null ? null : { enabled: factory.enabled },
        shipped: held?.shipped ?? 0,
        inReview: held?.inReview ?? 0,
        decisions: held?.decisions ?? 0,
        ...runsOfProject({ project, rows, runs }),
      }
    }),
    decisions: items.map((item) => ({
      ...backlogSummaryOf({ names, item }),
      projectName: nameOf.get(item.projectId) ?? '',
    })),
    decisionsTotal: [...counts.values()].reduce((total, held) => total + held.decisions, 0),
  }
  return { output, stale }
}
