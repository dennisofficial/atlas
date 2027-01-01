import type { Routine } from '@dltech/atlas-protocol'

import { type Held, isClash, mergedValueOf, patchedHeldOf, UNTOUCHED_FIELD } from '../held'
import {
  draftOf,
  type RoutineDraft,
  type RoutineModelChoice,
  sameModelChoice,
} from './routine-draft'

export type RoutineField =
  | 'name'
  | 'prompt'
  | 'when'
  | 'timezone'
  | 'once'
  | 'model'
  | 'publisher'
  | 'enabled'

export type RoutineHeld = { [K in RoutineField]: Held<RoutineDraft[K]> }

export type RoutineForm = { draft: RoutineDraft; conflicts: ReadonlySet<RoutineField> }

export const NO_ROUTINE_CONFLICTS: ReadonlySet<RoutineField> = new Set()

const UNTOUCHED: RoutineHeld = {
  name: UNTOUCHED_FIELD,
  prompt: UNTOUCHED_FIELD,
  when: UNTOUCHED_FIELD,
  timezone: UNTOUCHED_FIELD,
  once: UNTOUCHED_FIELD,
  model: UNTOUCHED_FIELD,
  publisher: UNTOUCHED_FIELD,
  enabled: UNTOUCHED_FIELD,
}

const freshDraftOf = (routine: Routine): RoutineDraft =>
  draftOf(routine, { projectId: routine.projectId, defaultTimezone: routine.timezone })

const modelCompared = (held: Held<RoutineModelChoice>, fresh: RoutineModelChoice) => ({
  ...held,
  fresh,
  same: sameModelChoice,
})

export const routineFormOf = ({
  routine,
  held,
}: {
  routine: Routine
  held: RoutineHeld | null
}): RoutineForm => {
  const fresh = freshDraftOf(routine)
  const mine = held ?? UNTOUCHED
  const clashes: Record<RoutineField, boolean> = {
    name: isClash({ ...mine.name, fresh: fresh.name }),
    prompt: isClash({ ...mine.prompt, fresh: fresh.prompt }),
    when: isClash({ ...mine.when, fresh: fresh.when }),
    timezone: isClash({ ...mine.timezone, fresh: fresh.timezone }),
    once: isClash({ ...mine.once, fresh: fresh.once }),
    model: isClash(modelCompared(mine.model, fresh.model)),
    publisher: isClash({ ...mine.publisher, fresh: fresh.publisher }),
    enabled: isClash({ ...mine.enabled, fresh: fresh.enabled }),
  }
  const fields: RoutineField[] = [
    'name',
    'prompt',
    'when',
    'timezone',
    'once',
    'model',
    'publisher',
    'enabled',
  ]
  return {
    draft: {
      ...fresh,
      name: mergedValueOf({ ...mine.name, fresh: fresh.name }),
      prompt: mergedValueOf({ ...mine.prompt, fresh: fresh.prompt }),
      when: mergedValueOf({ ...mine.when, fresh: fresh.when }),
      timezone: mergedValueOf({ ...mine.timezone, fresh: fresh.timezone }),
      once: mergedValueOf({ ...mine.once, fresh: fresh.once }),
      model: mergedValueOf(modelCompared(mine.model, fresh.model)),
      publisher: mergedValueOf({ ...mine.publisher, fresh: fresh.publisher }),
      enabled: mergedValueOf({ ...mine.enabled, fresh: fresh.enabled }),
    },
    conflicts: new Set(fields.filter((field) => clashes[field])),
  }
}

export const heldRoutineEditOf = ({
  routine,
  held,
  patch,
}: {
  routine: Routine
  held: RoutineHeld | null
  patch: Partial<RoutineDraft>
}): RoutineHeld => {
  const fresh = freshDraftOf(routine)
  const mine = held ?? UNTOUCHED
  return {
    name: patchedHeldOf({ held: mine.name, fresh: fresh.name, next: patch.name }),
    prompt: patchedHeldOf({ held: mine.prompt, fresh: fresh.prompt, next: patch.prompt }),
    when: patchedHeldOf({ held: mine.when, fresh: fresh.when, next: patch.when }),
    timezone: patchedHeldOf({ held: mine.timezone, fresh: fresh.timezone, next: patch.timezone }),
    once: patchedHeldOf({ held: mine.once, fresh: fresh.once, next: patch.once }),
    model: patchedHeldOf({
      held: mine.model,
      fresh: fresh.model,
      next: patch.model,
      same: sameModelChoice,
    }),
    publisher: patchedHeldOf({
      held: mine.publisher,
      fresh: fresh.publisher,
      next: patch.publisher,
    }),
    enabled: patchedHeldOf({ held: mine.enabled, fresh: fresh.enabled, next: patch.enabled }),
  }
}
