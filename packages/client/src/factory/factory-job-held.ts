import type { FactoryJob } from '@dltech/atlas-protocol'

import { type Held, isClash, mergedValueOf, patchedHeldOf, UNTOUCHED_FIELD } from '../held'
import { type FactoryJobDraft, factoryJobDraftOf } from './factory-job-edit'

export type FactoryJobField = keyof FactoryJobDraft

export type FactoryJobHeld = { [K in FactoryJobField]: Held<FactoryJobDraft[K]> }

export type FactoryJobForm = {
  draft: FactoryJobDraft
  conflicts: ReadonlySet<FactoryJobField>
}

const UNTOUCHED: FactoryJobHeld = {
  enabled: UNTOUCHED_FIELD,
  cron: UNTOUCHED_FIELD,
  instructions: UNTOUCHED_FIELD,
}

export const factoryJobFormOf = ({
  job,
  held,
}: {
  job: FactoryJob
  held: FactoryJobHeld | null
}): FactoryJobForm => {
  const fresh = factoryJobDraftOf(job)
  const { enabled, cron, instructions } = held ?? UNTOUCHED
  const clashes: Record<FactoryJobField, boolean> = {
    enabled: isClash({ ...enabled, fresh: fresh.enabled }),
    cron: isClash({ ...cron, fresh: fresh.cron }),
    instructions: isClash({ ...instructions, fresh: fresh.instructions }),
  }
  const fields: FactoryJobField[] = ['enabled', 'cron', 'instructions']
  return {
    draft: {
      enabled: mergedValueOf({ ...enabled, fresh: fresh.enabled }),
      cron: mergedValueOf({ ...cron, fresh: fresh.cron }),
      instructions: mergedValueOf({ ...instructions, fresh: fresh.instructions }),
    },
    conflicts: new Set(fields.filter((field) => clashes[field])),
  }
}

export const heldFactoryJobEditOf = ({
  job,
  held,
  patch,
}: {
  job: FactoryJob
  held: FactoryJobHeld | null
  patch: Partial<FactoryJobDraft>
}): FactoryJobHeld => {
  const fresh = factoryJobDraftOf(job)
  const mine = held ?? UNTOUCHED
  return {
    enabled: patchedHeldOf({ held: mine.enabled, fresh: fresh.enabled, next: patch.enabled }),
    cron: patchedHeldOf({ held: mine.cron, fresh: fresh.cron, next: patch.cron }),
    instructions: patchedHeldOf({
      held: mine.instructions,
      fresh: fresh.instructions,
      next: patch.instructions,
    }),
  }
}
