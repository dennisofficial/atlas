import {
  DEFAULT_OPEN_WORK_LIMIT,
  type EDataSource,
  EJobKind,
  JOB_TEMPLATES,
  missingDataSourcesOf,
  plannedJobOf,
} from '@dltech/atlas-core'
import type {
  FactoryJobInput,
  FactoryTurnOnInput,
  FactoryUpdateInput,
} from '@dltech/atlas-protocol'

import { FactoryRefusedError } from './errors'
import { draftNameOf, jobMatchOf, newJobRowOf, syncedJobOf } from './factory-jobs'
import type { FactoryProjectRow } from './factory-port'
import {
  changedPoliciesOf,
  lockOwnedFactoryProjectIn,
  personalMergePolicyIn,
  startingPoliciesOf,
} from './factory-project'
import type { ControlTx, RoutineRow } from './port'
import { createRoutineIn } from './routine-crud'

export type FactoryTurnOnRequest = FactoryTurnOnInput & { userId: string }
export type FactoryChangeRequest = FactoryUpdateInput & { userId: string }
export type FactoryAddJobRequest = { userId: string; projectId: string; timezone: string } & {
  job: FactoryJobInput
}

type Written<T> = { tx: ControlTx; request: T; at: string }

const NO_FACTORY = 'this project has no factory. Turn it on first'

const missingSourcesIn = async (args: {
  tx: ControlTx
  userId: string
  projectId: string
}): Promise<EDataSource[]> => missingDataSourcesOf(await args.tx.readAccessNames(args))

const jobsIn = async (args: { tx: ControlTx; projectId: string }): Promise<RoutineRow[]> =>
  (await args.tx.listProjectRoutines(args.projectId)).filter((row) => row.jobKind !== null)

const draftsOf = (args: {
  listed: readonly FactoryJobInput[] | undefined
  project: FactoryProjectRow
}): readonly FactoryJobInput[] => {
  if (args.listed !== undefined) return args.listed
  if (args.project.factory !== null) return []
  return JOB_TEMPLATES.filter((template) => template.startsOn).map(({ kind }) => ({ kind }))
}

const refuseRepeats = (drafts: readonly FactoryJobInput[]): void => {
  const seen = new Set<string>()
  for (const draft of drafts) {
    const key = draft.kind === EJobKind.Custom ? `custom:${draftNameOf(draft)}` : draft.kind
    if (seen.has(key)) {
      throw new FactoryRefusedError(`the list has the ${draftNameOf(draft)} job twice`)
    }
    seen.add(key)
  }
}

const createJobIn = async (args: {
  tx: ControlTx
  userId: string
  projectId: string
  timezone: string
  draft: FactoryJobInput
  missing: readonly EDataSource[]
  at: string
}): Promise<RoutineRow | undefined> => {
  const planned = plannedJobOf({ draft: args.draft, missing: args.missing })
  if (!planned.ok) throw new FactoryRefusedError(planned.reason)
  if (!planned.job.enabled && args.draft.kind !== EJobKind.Custom) return undefined
  return createRoutineIn({ tx: args.tx, row: newJobRowOf({ ...args, planned: planned.job }) })
}

const syncJobsIn = async (
  args: Written<FactoryTurnOnRequest> & { project: FactoryProjectRow },
): Promise<void> => {
  const { tx, request, at, project } = args
  const { userId, projectId, timezone } = request
  const missing = await missingSourcesIn({ tx, userId, projectId })
  const jobs = await jobsIn({ tx, projectId })
  const listed = new Map<string, FactoryJobInput>()
  for (const draft of draftsOf({ listed: request.jobs, project })) {
    const match = jobMatchOf({ jobs, draft })
    if (match !== undefined) listed.set(match.routineId, draft)
    else await createJobIn({ tx, userId, projectId, timezone, draft, missing, at })
  }
  const factoryWasOff = project.factory?.enabled === false
  for (const job of jobs) {
    const row = await tx.lockRoutine(job.routineId)
    if (row === undefined) continue
    const draft = listed.get(row.routineId)
    const next = syncedJobOf({ row, draft, timezone, missing, factoryWasOff, at })
    if (next !== undefined) await tx.updateRoutine(next)
  }
}

export const turnFactoryOnIn = async (args: Written<FactoryTurnOnRequest>): Promise<void> => {
  const { tx, request } = args
  const { userId, projectId } = request
  refuseRepeats(request.jobs ?? [])
  const project = await lockOwnedFactoryProjectIn({ tx, scope: request })
  const held = project.factory
  const mergePolicies = changedPoliciesOf({
    repos: project.repos,
    changes: request.repositories ?? [],
    policies:
      held?.mergePolicies ??
      startingPoliciesOf({
        repos: project.repos,
        policy: await personalMergePolicyIn({ tx, userId }),
      }),
  })
  const kept =
    held === null ? (project.backlogLimit ?? DEFAULT_OPEN_WORK_LIMIT) : project.backlogLimit
  await tx.writeFactoryProject({
    projectId,
    factory: { enabled: true, mergePolicies },
    backlogLimit: request.openWorkLimit === undefined ? kept : request.openWorkLimit,
  })
  await syncJobsIn({ ...args, project })
  await tx.announceRoutines({ userId, projectId })
}

export const turnFactoryOffIn = async (args: {
  tx: ControlTx
  userId: string
  projectId: string
}): Promise<void> => {
  const { tx, userId, projectId } = args
  const project = await lockOwnedFactoryProjectIn({ tx, scope: args })
  if (project.factory === null) return
  await tx.writeFactoryProject({
    projectId,
    factory: { ...project.factory, enabled: false },
    backlogLimit: project.backlogLimit,
  })
  await tx.announceRoutines({ userId, projectId })
}

export const changeFactoryIn = async (
  args: Omit<Written<FactoryChangeRequest>, 'at'>,
): Promise<void> => {
  const { tx, request } = args
  const { userId, projectId, openWorkLimit } = request
  const project = await lockOwnedFactoryProjectIn({ tx, scope: request })
  if (project.factory === null) throw new FactoryRefusedError(NO_FACTORY)
  const mergePolicies = changedPoliciesOf({
    repos: project.repos,
    changes: request.repositories ?? [],
    policies: project.factory.mergePolicies,
  })
  await tx.writeFactoryProject({
    projectId,
    factory: { ...project.factory, mergePolicies },
    backlogLimit: openWorkLimit === undefined ? project.backlogLimit : openWorkLimit,
  })
  await tx.announceRoutines({ userId, projectId })
}

export const addFactoryJobIn = async (args: Written<FactoryAddJobRequest>): Promise<RoutineRow> => {
  const { tx, request, at } = args
  const { userId, projectId, timezone, job } = request
  const project = await lockOwnedFactoryProjectIn({ tx, scope: request })
  if (project.factory === null) throw new FactoryRefusedError(NO_FACTORY)
  const missing = await missingSourcesIn({ tx, userId, projectId })
  const planned = plannedJobOf({ draft: job, missing })
  if (!planned.ok) throw new FactoryRefusedError(planned.reason)
  if (jobMatchOf({ jobs: await jobsIn({ tx, projectId }), draft: job }) !== undefined) {
    throw new FactoryRefusedError(`this project already has a ${planned.job.name} job`)
  }
  const row = newJobRowOf({ userId, projectId, timezone, draft: job, planned: planned.job, at })
  return createRoutineIn({ tx, row })
}
