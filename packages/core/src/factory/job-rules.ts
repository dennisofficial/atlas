import { EJobKind } from './kind'
import { jobTemplateOf, type EDataSource, DATA_SOURCE_NAMES } from './templates'

export type JobDraft = {
  kind: EJobKind
  name?: string | undefined
  instructions?: string | undefined
  cron?: string | undefined
  enabled?: boolean | undefined
}

export const missingSourceOf = (args: {
  kind: EJobKind
  missing: readonly EDataSource[]
}): EDataSource | null => {
  const needed = jobTemplateOf(args.kind)?.dataSource ?? null
  return needed !== null && args.missing.includes(needed) ? needed : null
}

export const missingSourceText = (args: { kind: EJobKind; source: EDataSource }): string =>
  `${jobTemplateOf(args.kind)?.name ?? args.kind} needs ${DATA_SOURCE_NAMES[args.source]}. Add an access grant or a secret that names it.`

export type PlannedJob = { name: string; cron: string; instructions: string; enabled: boolean }

export const JOB_NAME_BREAK_REFUSAL = 'a job name is one line'

export const isOneLine = (text: string): boolean => !/[\r\n\u2028\u2029]/.test(text)

export const plannedJobOf = (args: {
  draft: JobDraft
  missing: readonly EDataSource[]
}): { ok: true; job: PlannedJob } | { ok: false; reason: string } => {
  const { draft, missing } = args
  const template = jobTemplateOf(draft.kind)
  const name = draft.name?.trim() || template?.name
  const cron = draft.cron ?? template?.cron
  const instructions = draft.instructions?.trim() ?? ''
  if (name === undefined) return { ok: false, reason: 'a custom job needs a name' }
  if (!isOneLine(name)) return { ok: false, reason: JOB_NAME_BREAK_REFUSAL }
  if (draft.kind === EJobKind.Custom && instructions === '') {
    return { ok: false, reason: 'a custom job needs instructions' }
  }
  if (cron === undefined) return { ok: false, reason: 'a custom job needs a cron schedule' }
  const enabled = (draft.enabled ?? true) && missingSourceOf({ kind: draft.kind, missing }) === null
  return { ok: true, job: { name, cron, instructions, enabled } }
}
