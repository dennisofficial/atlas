import { randomUUID } from 'node:crypto'

import {
  type EDataSource,
  EJobKind,
  EPublisher,
  jobTemplateOf,
  missingSourceOf,
  type PlannedJob,
  storedJobPromptOf,
} from '@dltech/atlas-core'
import type { FactoryJobInput } from '@dltech/atlas-protocol'

import { FactoryRefusedError } from './errors'
import type { RoutineRow } from './routine-rows'
import { checkedCron, nextRunOf } from './routine-schedule'

export const draftNameOf = (draft: FactoryJobInput): string =>
  draft.name?.trim() || (jobTemplateOf(draft.kind)?.name ?? '')

export const jobMatchOf = (args: {
  jobs: readonly RoutineRow[]
  draft: FactoryJobInput
}): RoutineRow | undefined =>
  args.jobs.find(
    (row) =>
      row.jobKind === args.draft.kind &&
      (args.draft.kind !== EJobKind.Custom || row.name === draftNameOf(args.draft)),
  )

const scheduledAt = (args: { cron: string; timezone: string; at: string }): string =>
  nextRunOf({
    cron: checkedCron({ cron: args.cron, timezone: args.timezone, once: false }),
    timezone: args.timezone,
    after: new Date(args.at),
  })

export const newJobRowOf = (args: {
  userId: string
  projectId: string
  timezone: string
  draft: FactoryJobInput
  planned: PlannedJob
  at: string
}): RoutineRow => {
  const { draft, planned, timezone, at } = args
  return {
    routineId: randomUUID(),
    userId: args.userId,
    projectId: args.projectId,
    name: planned.name,
    prompt: storedJobPromptOf({ kind: draft.kind, instructions: planned.instructions }),
    cron: planned.cron,
    timezone,
    once: false,
    publisher: EPublisher.AtlasBot,
    jobKind: draft.kind,
    enabled: planned.enabled,
    modelRef: draft.model ?? null,
    modelEffort: draft.effort ?? null,
    modelFast: draft.fast ?? null,
    nextRunAt: scheduledAt({ cron: planned.cron, timezone, at }),
    lastRunAt: null,
    lastSessionId: null,
    createdAt: at,
    updatedAt: at,
  }
}

const listedChangesOf = (args: {
  row: RoutineRow
  kind: EJobKind
  draft: FactoryJobInput
  timezone: string
  missing: readonly EDataSource[]
}): RoutineRow => {
  const { row, kind, draft } = args
  const instructions = draft.instructions?.trim()
  if (kind === EJobKind.Custom && instructions === '') {
    throw new FactoryRefusedError('a custom job needs instructions')
  }
  const resumable = missingSourceOf({ kind, missing: args.missing }) === null
  return {
    ...row,
    ...(instructions === undefined ? {} : { prompt: storedJobPromptOf({ kind, instructions }) }),
    ...(draft.cron === undefined ? {} : { cron: draft.cron, timezone: args.timezone }),
    ...(draft.model === undefined ? {} : { modelRef: draft.model }),
    ...(draft.effort === undefined ? {} : { modelEffort: draft.effort }),
    ...(draft.fast === undefined ? {} : { modelFast: draft.fast }),
    enabled: draft.enabled === undefined ? row.enabled : draft.enabled && resumable,
  }
}

export const syncedJobOf = (args: {
  row: RoutineRow
  draft: FactoryJobInput | undefined
  timezone: string
  missing: readonly EDataSource[]
  factoryWasOff: boolean
  at: string
}): RoutineRow | undefined => {
  const { row, draft, at } = args
  const kind = row.jobKind
  if (kind === null) return undefined
  const next = draft === undefined ? row : listedChangesOf({ ...args, row, kind, draft })
  const moved = next.cron !== row.cron || next.timezone !== row.timezone
  const resumed =
    next.enabled &&
    (!row.enabled || (args.factoryWasOff && Date.parse(row.nextRunAt) <= Date.parse(at)))
  const nextRunAt = moved || resumed ? scheduledAt({ ...next, at }) : row.nextRunAt
  if (draft === undefined && nextRunAt === row.nextRunAt) return undefined
  return { ...next, nextRunAt, updatedAt: at }
}
