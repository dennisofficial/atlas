import {
  DEFAULT_OPEN_WORK_LIMIT,
  type EDataSource,
  EJobKind,
  type EMergePolicy,
  JOB_TEMPLATES,
  MAX_OPEN_WORK_LIMIT,
  missingSourceOf,
} from '@dltech/atlas-core'
import type {
  FactoryJob,
  FactoryJobInput,
  FactoryRepository,
  FactoryTurnOnInput,
  FactoryView,
} from '@dltech/atlas-protocol'

export const CUSTOM_JOB_CRON = '0 9 * * *'

export type FactorySetupJob = {
  key: string
  kind: EJobKind
  name: string
  description: string
  missing: EDataSource | null
  enabled: boolean
  cron: string
  instructions: string
  routineId: string | null
  savedCron: string | null
  savedEnabled: boolean | null
  timezone: string | null
}

export type FactorySetupDraft = {
  jobs: readonly FactorySetupJob[]
  repositories: readonly FactoryRepository[]
  openWorkLimit: string
  savedRepositories: readonly FactoryRepository[]
  savedOpenWorkLimit: string
}

export const factoryJobSwitchLockedOf = (
  job: Pick<FactorySetupJob, 'missing' | 'enabled' | 'savedEnabled'>,
): boolean => job.missing !== null && !job.enabled && job.savedEnabled !== true

const existingJobOf = (args: {
  job: FactoryJob
  description: string
  missing: EDataSource | null
}): FactorySetupJob => {
  const { routine, instructions } = args.job
  const kind = routine.jobKind ?? EJobKind.Custom
  return {
    key: routine.routineId,
    kind,
    name: routine.name,
    description: args.description,
    missing: args.missing,
    enabled: routine.enabled,
    cron: routine.cron,
    instructions,
    routineId: routine.routineId,
    savedCron: routine.cron,
    savedEnabled: routine.enabled,
    timezone: routine.timezone,
  }
}

const templateJobsOf = (view: FactoryView): FactorySetupJob[] =>
  JOB_TEMPLATES.map((template) => {
    const { kind, name, description, cron } = template
    const missing = missingSourceOf({ kind, missing: view.missingSources })
    const job = view.jobs.find((entry) => entry.routine.jobKind === kind)
    if (job !== undefined) return existingJobOf({ job, description, missing })
    const startsOn = view.factory === null && template.startsOn && missing === null
    return {
      key: kind,
      kind,
      name,
      description,
      missing,
      enabled: startsOn,
      cron,
      instructions: '',
      routineId: null,
      savedCron: null,
      savedEnabled: null,
      timezone: null,
    }
  })

export const factorySetupDraftOf = (view: FactoryView): FactorySetupDraft => {
  const custom = view.jobs
    .filter((job) => job.routine.jobKind === EJobKind.Custom)
    .map((job) => existingJobOf({ job, description: job.instructions, missing: null }))
  const limit =
    view.factory === null ? (view.openWorkLimit ?? DEFAULT_OPEN_WORK_LIMIT) : view.openWorkLimit
  const openWorkLimit = limit === null ? '' : String(limit)
  return {
    jobs: [...templateJobsOf(view), ...custom],
    repositories: view.repositories,
    openWorkLimit,
    savedRepositories: view.repositories,
    savedOpenWorkLimit: openWorkLimit,
  }
}

export const withJobChanged = (args: {
  draft: FactorySetupDraft
  key: string
  patch: Partial<Pick<FactorySetupJob, 'enabled' | 'cron'>>
}): FactorySetupDraft => ({
  ...args.draft,
  jobs: args.draft.jobs.map((job) => (job.key === args.key ? { ...job, ...args.patch } : job)),
})

export const withRepositoryPolicy = (args: {
  draft: FactorySetupDraft
  repo: string
  policy: EMergePolicy
}): FactorySetupDraft => ({
  ...args.draft,
  repositories: args.draft.repositories.map((entry) =>
    entry.repo === args.repo ? { ...entry, policy: args.policy } : entry,
  ),
})

export const customJobRefusalOf = (args: {
  draft: FactorySetupDraft
  name: string
  instructions: string
}): string | null => {
  const name = args.name.trim().toLowerCase()
  if (name === '') return 'Give the job a name.'
  if (args.draft.jobs.some((job) => job.name.toLowerCase() === name)) {
    return 'That job already exists.'
  }
  return args.instructions.trim() === '' ? 'Write what the job should do.' : null
}

export const withCustomJobAdded = (args: {
  draft: FactorySetupDraft
  name: string
  instructions: string
}): FactorySetupDraft => {
  const name = args.name.trim()
  const instructions = args.instructions.trim()
  const job: FactorySetupJob = {
    key: `custom:${name}`,
    kind: EJobKind.Custom,
    name,
    description: instructions,
    missing: null,
    enabled: true,
    cron: CUSTOM_JOB_CRON,
    instructions,
    routineId: null,
    savedCron: null,
    savedEnabled: null,
    timezone: null,
  }
  return { ...args.draft, jobs: [...args.draft.jobs, job] }
}

export const enabledJobCountOf = (draft: FactorySetupDraft): number =>
  draft.jobs.filter((job) => job.enabled).length

const openWorkLimitOf = (raw: string): number | null | undefined => {
  if (raw.trim() === '') return null
  const limit = Number(raw)
  const valid = Number.isInteger(limit) && limit >= 1 && limit <= MAX_OPEN_WORK_LIMIT
  return valid ? limit : undefined
}

export const factorySetupBlockerOf = (args: {
  draft: FactorySetupDraft
  turningOn: boolean
}): string | null => {
  if (openWorkLimitOf(args.draft.openWorkLimit) === undefined) {
    return `The open work limit is a number from 1 to ${MAX_OPEN_WORK_LIMIT}.`
  }
  if (!args.turningOn) return null
  if (args.draft.repositories.length === 0) return 'Connect a repository first.'
  return enabledJobCountOf(args.draft) === 0 ? 'Turn on a job first.' : null
}

const jobInputOf = (job: FactorySetupJob): FactoryJobInput | null => {
  const custom = job.kind === EJobKind.Custom
  const name = custom ? { name: job.name } : {}
  if (job.routineId !== null) {
    const changes = {
      ...(job.enabled === job.savedEnabled ? {} : { enabled: job.enabled }),
      ...(job.cron === job.savedCron ? {} : { cron: job.cron }),
    }
    return Object.keys(changes).length === 0 ? null : { kind: job.kind, ...name, ...changes }
  }
  if (!custom && !job.enabled) return null
  const instructions = custom ? { instructions: job.instructions } : {}
  return { kind: job.kind, ...name, ...instructions, cron: job.cron, enabled: job.enabled }
}

const changedInputOf = (draft: FactorySetupDraft) => {
  const saved = new Map(draft.savedRepositories.map(({ repo, policy }) => [repo, policy]))
  const repositories = draft.repositories.filter(({ repo, policy }) => saved.get(repo) !== policy)
  const limit = openWorkLimitOf(draft.openWorkLimit) ?? null
  const kept = limit === openWorkLimitOf(draft.savedOpenWorkLimit)
  return {
    ...(repositories.length === 0 ? {} : { repositories }),
    ...(kept ? {} : { openWorkLimit: limit }),
  }
}

export const factoryTurnOnInputOf = (args: {
  draft: FactorySetupDraft
  projectId: string
  timezone: string
}): FactoryTurnOnInput => ({
  projectId: args.projectId,
  timezone: args.timezone,
  jobs: args.draft.jobs.map(jobInputOf).filter((job) => job !== null),
  ...changedInputOf(args.draft),
})
