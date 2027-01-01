import type { Routine, RoutineUpdateInput } from '@dltech/atlas-protocol'

import {
  draftOf,
  modelPatchOf,
  routineSaveOf,
  sameModelChoice,
  type RoutineDraft,
} from './routine-draft'

export type RoutineEdit =
  | { ok: true; update: RoutineUpdateInput | null }
  | { ok: false; reason: string }

export const routineEditOf = ({
  routine,
  draft,
}: {
  routine: Routine
  draft: RoutineDraft
}): RoutineEdit => {
  const save = routineSaveOf(draft)
  if (!save.ok) return save
  const { name, prompt, cron, timezone, once } = save.body
  const saved = draftOf(routine, {
    projectId: routine.projectId,
    defaultTimezone: routine.timezone,
  })
  const changes = {
    ...(name === routine.name.trim() ? {} : { name }),
    ...(prompt === routine.prompt ? {} : { prompt }),
    ...(draft.when === saved.when || cron === routine.cron ? {} : { cron }),
    ...(timezone === routine.timezone ? {} : { timezone }),
    ...(once === routine.once ? {} : { once }),
    ...(sameModelChoice(draft.model, saved.model) ? {} : modelPatchOf(draft.model)),
    ...(draft.publisher === saved.publisher ? {} : { publisher: draft.publisher }),
    ...(draft.enabled === saved.enabled ? {} : { enabled: draft.enabled }),
  }
  return {
    ok: true,
    update: Object.keys(changes).length === 0 ? null : { routineId: routine.routineId, ...changes },
  }
}
