import {
  EJobKind,
  type EPublisher,
  isOneLine,
  JOB_NAME_BREAK_REFUSAL,
  missingDataSourcesOf,
  missingSourceOf,
  missingSourceText,
  storedJobPromptOf,
} from '@dltech/atlas-core'

import type { ControlTx, RoutineRow } from './port'
import { RoutineInvalidError } from './routine-schedule'

export type RoutinePatch = {
  name?: string | undefined
  prompt?: string | undefined
  cron?: string | undefined
  timezone?: string | undefined
  once?: boolean | undefined
  publisher?: EPublisher | undefined
  enabled?: boolean | undefined
  modelRef?: string | null | undefined
  modelEffort?: string | null | undefined
  modelFast?: boolean | null | undefined
}

const patched = (
  row: RoutineRow,
  patch: RoutinePatch,
  at: string,
  nextRunAt: string,
): RoutineRow => ({
  ...row,
  ...(patch.name === undefined ? {} : { name: patch.name }),
  ...(patch.prompt === undefined ? {} : { prompt: patch.prompt }),
  ...(patch.cron === undefined ? {} : { cron: patch.cron }),
  ...(patch.timezone === undefined ? {} : { timezone: patch.timezone }),
  ...(patch.once === undefined ? {} : { once: patch.once }),
  ...(patch.publisher === undefined ? {} : { publisher: patch.publisher }),
  ...(patch.enabled === undefined ? {} : { enabled: patch.enabled }),
  ...(patch.modelRef === undefined ? {} : { modelRef: patch.modelRef }),
  ...(patch.modelEffort === undefined ? {} : { modelEffort: patch.modelEffort }),
  ...(patch.modelFast === undefined ? {} : { modelFast: patch.modelFast }),
  nextRunAt,
  updatedAt: at,
})

const checkedJobPatchIn = async (params: {
  tx: ControlTx
  routine: RoutineRow
  patch: RoutinePatch
}): Promise<RoutinePatch> => {
  const { tx, routine, patch } = params
  const kind = routine.jobKind
  if (kind === null) {
    if (patch.prompt === '') throw new RoutineInvalidError('a routine needs a prompt')
    return patch
  }
  if (patch.once === true) {
    throw new RoutineInvalidError('a factory job repeats, so it cannot run once')
  }
  if (patch.name !== undefined && !isOneLine(patch.name)) {
    throw new RoutineInvalidError(JOB_NAME_BREAK_REFUSAL)
  }
  if (kind === EJobKind.Custom && patch.prompt?.trim() === '') {
    throw new RoutineInvalidError('a custom job needs instructions')
  }
  if (patch.enabled === true && !routine.enabled) {
    const names = await tx.readAccessNames(routine)
    const source = missingSourceOf({ kind, missing: missingDataSourcesOf(names) })
    if (source !== null) throw new RoutineInvalidError(missingSourceText({ kind, source }))
  }
  if (patch.prompt === undefined) return patch
  return { ...patch, prompt: storedJobPromptOf({ kind, instructions: patch.prompt }) }
}

const announceIn = (tx: ControlTx, row: RoutineRow): Promise<void> =>
  tx.announceRoutines({ userId: row.userId, projectId: row.projectId })

export const createRoutineIn = async (params: {
  tx: ControlTx
  row: RoutineRow
}): Promise<RoutineRow> => {
  await params.tx.insertRoutine(params.row)
  await announceIn(params.tx, params.row)
  return params.row
}

export const updateRoutineIn = async (params: {
  tx: ControlTx
  routineId: string
  userId: string
  patch: RoutinePatch
  nextRunAt?: string | undefined
  at: string
}): Promise<RoutineRow | undefined> => {
  const routine = await params.tx.lockRoutine(params.routineId)
  if (routine === undefined || routine.userId !== params.userId) return undefined
  const patch = await checkedJobPatchIn({ tx: params.tx, routine, patch: params.patch })
  const row = patched(routine, patch, params.at, params.nextRunAt ?? routine.nextRunAt)
  await params.tx.updateRoutine(row)
  await announceIn(params.tx, row)
  return row
}

export const deleteRoutineIn = async (params: {
  tx: ControlTx
  routineId: string
  userId: string
  projectId?: string | undefined
}): Promise<boolean> => {
  const routine = await params.tx.lockRoutine(params.routineId)
  if (routine === undefined || routine.userId !== params.userId) return false
  if (params.projectId !== undefined && routine.projectId !== params.projectId) return false
  await params.tx.deleteRoutine(params.routineId)
  await announceIn(params.tx, routine)
  await params.tx.announceBacklog(routine.projectId)
  return true
}
