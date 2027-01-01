import { EBacklogState, ESessionStatus } from '@dltech/atlas-core'
import type {
  FactoryFailedJob,
  FactoryJob,
  FactoryListOutput,
  FactoryProjectSummary,
} from '@dltech/atlas-protocol'

import { backlogNamesIn, backlogSummaryOf } from './backlog-views'
import { factoryJobsIn, shippedSinceIn } from './factory-views'
import type { ControlTx } from './port'

export type FactoryProjectDraft = {
  summary: Omit<FactoryProjectSummary, 'failedJobs' | 'nextRunAt'>
  jobs: FactoryJob[]
}

export type FactoryOverviewDraft = {
  projects: FactoryProjectDraft[]
  decisions: FactoryListOutput['decisions']
}

const FAILED_STATES: ReadonlySet<ESessionStatus> = new Set([
  ESessionStatus.Failed,
  ESessionStatus.StartFailed,
  ESessionStatus.SetupFailed,
])

const failedJobOf = ({ routine, lastRun }: FactoryJob): FactoryFailedJob[] => {
  if (lastRun === null) return []
  const failed =
    lastRun.outcome === 'failed' || (lastRun.state !== null && FAILED_STATES.has(lastRun.state))
  if (!failed) return []
  const { at, reason, sessionId } = lastRun
  return [{ routineId: routine.routineId, name: routine.name, at, reason, sessionId }]
}

export const factorySummaryOf = ({ summary, jobs }: FactoryProjectDraft): FactoryProjectSummary => {
  const due = jobs.flatMap((job) => (job.nextRunAt === null ? [] : [job.nextRunAt])).toSorted()
  return { ...summary, nextRunAt: due[0] ?? null, failedJobs: jobs.flatMap(failedJobOf) }
}

const projectDraftIn = async (args: {
  tx: ControlTx
  projectId: string
  since: string
}): Promise<FactoryProjectDraft | undefined> => {
  const { tx, projectId, since } = args
  const project = await tx.readFactoryProject(projectId)
  if (project === undefined) return undefined
  const { factory } = project
  return {
    summary: {
      projectId,
      projectName: project.name,
      factory: factory === null ? null : { enabled: factory.enabled },
      shipped: (await shippedSinceIn({ tx, projectId, since })).length,
      inReview: await tx.countBacklogItems({ projectId, states: [EBacklogState.InReview] }),
      decisions: 0,
    },
    jobs: factory === null ? [] : await factoryJobsIn({ tx, project }),
  }
}

export const factoryOverviewIn = async (args: {
  tx: ControlTx
  userId: string
  since: string
}): Promise<FactoryOverviewDraft> => {
  const { tx, userId, since } = args
  const owned = await tx.readOwnedProjects({ userId })
  const projects: FactoryProjectDraft[] = []
  for (const projectId of owned.keys()) {
    const draft = await projectDraftIn({ tx, projectId, since })
    if (draft !== undefined) projects.push(draft)
  }
  const factoryIds = projects.flatMap(({ summary }) =>
    summary.factory === null ? [] : [summary.projectId],
  )
  const items = await tx.openBacklogDecisions(factoryIds)
  const names = await backlogNamesIn({ tx, items })
  const decisions = items
    .toSorted((left, right) =>
      (left.decision?.askedAt ?? '').localeCompare(right.decision?.askedAt ?? ''),
    )
    .map((item) => ({
      ...backlogSummaryOf({ names, item }),
      projectName: owned.get(item.projectId) ?? '',
    }))
  return {
    decisions,
    projects: projects.map(({ summary, jobs }) => ({
      jobs,
      summary: {
        ...summary,
        decisions: items.filter((item) => item.projectId === summary.projectId).length,
      },
    })),
  }
}
