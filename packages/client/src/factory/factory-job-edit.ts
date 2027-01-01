import { type EDataSource, EJobKind, missingSourceText } from '@dltech/atlas-core'
import type { FactoryJob, RoutineUpdateInput } from '@dltech/atlas-protocol'

export type FactoryJobDraft = { enabled: boolean; cron: string; instructions: string }

export const factoryJobDraftOf = (job: FactoryJob): FactoryJobDraft => ({
  enabled: job.routine.enabled,
  cron: job.routine.cron,
  instructions: job.instructions,
})

export const factoryJobBlockerOf = ({
  draft,
  kind,
  missing,
  savedEnabled = false,
}: {
  draft: FactoryJobDraft
  kind: EJobKind
  missing: EDataSource | null
  savedEnabled?: boolean
}): string | null => {
  const turnsOn = draft.enabled && !savedEnabled
  if (turnsOn && missing !== null) return missingSourceText({ kind, source: missing })
  return kind === EJobKind.Custom && draft.instructions.trim() === ''
    ? 'Write what the job should do.'
    : null
}

export const factoryJobUpdateOf = ({
  job,
  draft,
}: {
  job: FactoryJob
  draft: FactoryJobDraft
}): RoutineUpdateInput | null => {
  const instructions = draft.instructions.trim()
  const changes = {
    ...(instructions === job.instructions.trim() ? {} : { prompt: instructions }),
    ...(draft.cron === job.routine.cron ? {} : { cron: draft.cron }),
    ...(draft.enabled === job.routine.enabled ? {} : { enabled: draft.enabled }),
  }
  return Object.keys(changes).length === 0 ? null : { routineId: job.routine.routineId, ...changes }
}
