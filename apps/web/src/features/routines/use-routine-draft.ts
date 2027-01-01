'use client'

import { useState } from 'react'

import {
  draftOf,
  heldRoutineEditOf,
  NO_ROUTINE_CONFLICTS,
  routineFormOf,
  type RoutineDraft,
  type RoutineForm,
  type RoutineHeld,
} from '@dltech/atlas-client/routines'
import type { Routine } from '@dltech/atlas-protocol'

export function useRoutineDraft({
  routine,
  projectId,
  defaultTimezone,
}: {
  routine: Routine | undefined
  projectId: string
  defaultTimezone: string
}): RoutineForm & { patch: (next: Partial<RoutineDraft>) => void } {
  const [created, setCreated] = useState(() => draftOf(undefined, { projectId, defaultTimezone }))
  const [held, setHeld] = useState<RoutineHeld | null>(null)
  if (routine === undefined) {
    return {
      draft: created,
      conflicts: NO_ROUTINE_CONFLICTS,
      patch: (next) => setCreated((current) => ({ ...current, ...next })),
    }
  }
  return {
    ...routineFormOf({ routine, held }),
    patch: (next) =>
      setHeld((current) => heldRoutineEditOf({ routine, held: current, patch: next })),
  }
}
