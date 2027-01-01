import { EPublisher } from '@dltech/atlas-core'
import type { Routine } from '@dltech/atlas-protocol'
import { parseScheduleText } from '@dltech/atlas-schedule'

import { cronOf, isKnownTimezone, scheduleSummaryOf } from './routine-schedule'
import { cronOfFields, DEFAULT_SCHEDULE_FIELDS } from './routine-schedule-fields'

export interface RoutineModelChoice {
  id: string
  effort: string
  fast: boolean
}

export const UNSET_ROUTINE_MODEL: RoutineModelChoice = { id: '', effort: '', fast: false }

export interface RoutineDraft {
  projectId: string
  name: string
  prompt: string
  when: string
  cron: string | null
  timezone: string
  once: boolean
  model: RoutineModelChoice
  publisher: EPublisher
  storedPublisher: EPublisher
  enabled: boolean
  storedEnabled: boolean
}

export type DraftSchedule = { ok: true; cron: string } | { ok: false; reason: string }

export type RoutineSaveBody = {
  name: string
  prompt: string
  cron: string
  timezone: string
  once: boolean
  model: string | null
  effort: string | null
  fast: boolean | null
  publisher?: EPublisher
  enabled?: boolean
}

export type RoutineSave = { ok: true; body: RoutineSaveBody } | { ok: false; reason: string }

export const NEW_ROUTINE_WHEN = scheduleSummaryOf(cronOfFields(DEFAULT_SCHEDULE_FIELDS))

const publisherFieldsOf = (
  routine: Routine | undefined,
): Pick<RoutineDraft, 'publisher' | 'storedPublisher'> => {
  const publisher = routine?.publisher ?? EPublisher.Operator
  return { publisher, storedPublisher: publisher }
}

const enabledFieldsOf = (
  routine: Routine | undefined,
): Pick<RoutineDraft, 'enabled' | 'storedEnabled'> => {
  const enabled = routine?.enabled ?? true
  return { enabled, storedEnabled: enabled }
}

export const draftOf = (
  routine: Routine | undefined,
  args: { projectId: string; defaultTimezone: string },
): RoutineDraft =>
  routine === undefined
    ? {
        projectId: args.projectId,
        name: '',
        prompt: '',
        when: NEW_ROUTINE_WHEN,
        cron: null,
        timezone: args.defaultTimezone,
        once: false,
        model: UNSET_ROUTINE_MODEL,
        ...publisherFieldsOf(routine),
        ...enabledFieldsOf(routine),
      }
    : {
        projectId: routine.projectId,
        name: routine.name,
        prompt: routine.prompt,
        when: scheduleSummaryOf(routine.cron),
        cron: cronOf(routine.cron) === null ? null : routine.cron,
        timezone: routine.timezone,
        once: routine.once,
        model:
          routine.model === null
            ? UNSET_ROUTINE_MODEL
            : { id: routine.model, effort: routine.effort ?? '', fast: routine.fast === true },
        ...publisherFieldsOf(routine),
        ...enabledFieldsOf(routine),
      }

export const scheduleOfDraft = (draft: RoutineDraft): DraftSchedule => {
  if (draft.cron !== null && draft.when === scheduleSummaryOf(draft.cron)) {
    return { ok: true, cron: draft.cron }
  }
  const parsed = parseScheduleText(draft.when)
  return parsed.ok ? { ok: true, cron: parsed.cron.expression } : parsed
}

export const modelPatchOf = (
  choice: RoutineModelChoice,
): { model: string | null; effort: string | null; fast: boolean | null } =>
  choice.id === ''
    ? { model: null, effort: null, fast: null }
    : { model: choice.id, effort: choice.effort === '' ? null : choice.effort, fast: choice.fast }

export const sameModelChoice = (left: RoutineModelChoice, right: RoutineModelChoice): boolean => {
  const one = modelPatchOf(left)
  const other = modelPatchOf(right)
  return one.model === other.model && one.effort === other.effort && one.fast === other.fast
}

export const routineSaveOf = (draft: RoutineDraft): RoutineSave => {
  if (draft.name.trim() === '') return { ok: false, reason: 'Give the routine a name' }
  if (draft.prompt.trim() === '') {
    return { ok: false, reason: 'Write the prompt the routine sends' }
  }
  const schedule = scheduleOfDraft(draft)
  if (!schedule.ok) return schedule
  const timezone = draft.timezone.trim()
  if (timezone === '') {
    return { ok: false, reason: 'Give the routine a timezone, like Europe/London' }
  }
  if (!isKnownTimezone(timezone)) return { ok: false, reason: `Unknown timezone: ${timezone}` }
  return {
    ok: true,
    body: {
      name: draft.name.trim(),
      prompt: draft.prompt,
      cron: schedule.cron,
      timezone,
      once: draft.once,
      ...modelPatchOf(draft.model),
      ...(draft.publisher === draft.storedPublisher ? {} : { publisher: draft.publisher }),
      ...(draft.enabled === draft.storedEnabled ? {} : { enabled: draft.enabled }),
    },
  }
}
