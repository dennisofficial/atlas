import { EJobKind, type EMergePolicy } from '@dltech/atlas-core'

import type { FactorySetupDraft, FactorySetupJob } from './factory-setup'

export type FactorySetupHeld = { base: FactorySetupDraft; edited: FactorySetupDraft }

export type FactorySetupConflicts = {
  jobs: ReadonlySet<string>
  repositories: ReadonlySet<string>
  openWorkLimit: boolean
}

export const NO_FACTORY_CONFLICTS: FactorySetupConflicts = {
  jobs: new Set(),
  repositories: new Set(),
  openWorkLimit: false,
}

export const FACTORY_CHANGED_ELSEWHERE = 'Changed elsewhere. Saving keeps your choice.'

type Held<T> = { base: T | undefined; edited: T | undefined }

const isEdited = <T>({ base, edited }: Held<T>): boolean => edited !== undefined && edited !== base

const mergedValueOf = <T>(args: Held<T> & { fresh: T }): T =>
  args.edited !== undefined && isEdited(args) ? args.edited : args.fresh

const isClash = <T>(args: Held<T> & { fresh: T }): boolean =>
  isEdited(args) && args.fresh !== args.base && args.fresh !== args.edited

const isSameJob = (held: FactorySetupJob, job: FactorySetupJob): boolean => {
  if (held.routineId !== null) return held.routineId === job.routineId
  if (held.kind !== job.kind) return false
  return held.kind !== EJobKind.Custom || held.name === job.name
}

const isTypedByOperator = (job: FactorySetupJob): boolean =>
  job.kind === EJobKind.Custom && job.routineId === null

const heldJobOf = (args: { held: FactorySetupHeld | null; job: FactorySetupJob }) => {
  const edited = args.held?.edited.jobs.find((entry) => isSameJob(entry, args.job))
  const base = args.held?.base.jobs.find((entry) => entry.key === edited?.key)
  const field = <K extends 'enabled' | 'cron'>(key: K): Held<FactorySetupJob[K]> => ({
    base: base?.[key],
    edited: edited?.[key],
  })
  return { edited, enabled: field('enabled'), cron: field('cron') }
}

const heldPolicyOf = (args: {
  held: FactorySetupHeld | null
  repo: string
}): Held<EMergePolicy> => {
  const policyIn = (draft: FactorySetupDraft | undefined) =>
    draft?.repositories.find((entry) => entry.repo === args.repo)?.policy
  return { base: policyIn(args.held?.base), edited: policyIn(args.held?.edited) }
}

const heldLimitOf = (held: FactorySetupHeld | null): Held<string> => ({
  base: held?.base.openWorkLimit,
  edited: held?.edited.openWorkLimit,
})

export const rebasedFactoryDraftOf = ({
  fresh,
  held,
}: {
  fresh: FactorySetupDraft
  held: FactorySetupHeld | null
}): FactorySetupDraft => {
  if (held === null) return fresh
  const jobs = fresh.jobs.map((job) => {
    const mine = heldJobOf({ held, job })
    return {
      ...job,
      enabled: mergedValueOf({ ...mine.enabled, fresh: job.enabled }),
      cron: mergedValueOf({ ...mine.cron, fresh: job.cron }),
    }
  })
  const added = held.edited.jobs.filter(
    (job) => isTypedByOperator(job) && !fresh.jobs.some((other) => isSameJob(job, other)),
  )
  return {
    ...fresh,
    jobs: [...jobs, ...added],
    repositories: fresh.repositories.map(({ repo, policy }) => ({
      repo,
      policy: mergedValueOf({ ...heldPolicyOf({ held, repo }), fresh: policy }),
    })),
    openWorkLimit: mergedValueOf({ ...heldLimitOf(held), fresh: fresh.openWorkLimit }),
  }
}

const heldValueOf = <T>(args: Held<T> & { next: T; shown: T; fresh: T }) => {
  if (args.next !== args.shown) return { base: args.fresh, edited: args.next }
  if (args.base !== undefined && args.edited !== undefined && isEdited(args)) {
    return { base: args.base, edited: args.edited }
  }
  return { base: args.shown, edited: args.shown }
}

export const heldFactoryEditOf = ({
  fresh,
  held,
  next,
}: {
  fresh: FactorySetupDraft
  held: FactorySetupHeld | null
  next: FactorySetupDraft
}): FactorySetupHeld => {
  const shown = rebasedFactoryDraftOf({ fresh, held })
  const jobs = next.jobs.map((job) => {
    const before = shown.jobs.find((entry) => entry.key === job.key)
    const latest = before && fresh.jobs.find((entry) => isSameJob(before, entry))
    if (before === undefined || latest === undefined) return { base: job, edited: job }
    const mine = heldJobOf({ held, job: before })
    const enabled = heldValueOf({
      ...mine.enabled,
      next: job.enabled,
      shown: before.enabled,
      fresh: latest.enabled,
    })
    const cron = heldValueOf({
      ...mine.cron,
      next: job.cron,
      shown: before.cron,
      fresh: latest.cron,
    })
    return {
      base: { ...latest, enabled: enabled.base, cron: cron.base },
      edited: { ...latest, enabled: enabled.edited, cron: cron.edited },
    }
  })
  const repositories = next.repositories.map(({ repo, policy }) => {
    const before = shown.repositories.find((entry) => entry.repo === repo)?.policy ?? policy
    const latest = fresh.repositories.find((entry) => entry.repo === repo)?.policy ?? policy
    const value = heldValueOf({
      ...heldPolicyOf({ held, repo }),
      next: policy,
      shown: before,
      fresh: latest,
    })
    return { base: { repo, policy: value.base }, edited: { repo, policy: value.edited } }
  })
  const limit = heldValueOf({
    ...heldLimitOf(held),
    next: next.openWorkLimit,
    shown: shown.openWorkLimit,
    fresh: fresh.openWorkLimit,
  })
  return {
    base: {
      ...fresh,
      jobs: jobs.map((job) => job.base),
      repositories: repositories.map((entry) => entry.base),
      openWorkLimit: limit.base,
    },
    edited: {
      ...fresh,
      jobs: jobs.map((job) => job.edited),
      repositories: repositories.map((entry) => entry.edited),
      openWorkLimit: limit.edited,
    },
  }
}

export const factoryConflictsOf = ({
  fresh,
  held,
}: {
  fresh: FactorySetupDraft
  held: FactorySetupHeld | null
}): FactorySetupConflicts => {
  if (held === null) return NO_FACTORY_CONFLICTS
  const jobs = fresh.jobs.filter((job) => {
    const mine = heldJobOf({ held, job })
    const takenName =
      mine.edited !== undefined && isTypedByOperator(mine.edited) && job.routineId !== null
    return (
      takenName ||
      isClash({ ...mine.enabled, fresh: job.enabled }) ||
      isClash({ ...mine.cron, fresh: job.cron })
    )
  })
  const repositories = fresh.repositories.filter(({ repo, policy }) =>
    isClash({ ...heldPolicyOf({ held, repo }), fresh: policy }),
  )
  return {
    jobs: new Set(jobs.map((job) => job.key)),
    repositories: new Set(repositories.map((entry) => entry.repo)),
    openWorkLimit: isClash({ ...heldLimitOf(held), fresh: fresh.openWorkLimit }),
  }
}
