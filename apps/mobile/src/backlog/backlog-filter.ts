import { ALL_ROUTINES, NO_ROUTINE, routineFilterOf } from '@dltech/atlas-client/backlog'
import type { Routine } from '@dltech/atlas-protocol'

export const ALL_ROUTINES_LABEL = 'All routines'
export const NO_ROUTINE_LABEL = 'No routine'

export type IBacklogFilterChoice = { value: string; label: string }

export const backlogFilterChoicesOf = (
  routines: readonly Pick<Routine, 'routineId' | 'name'>[],
): readonly IBacklogFilterChoice[] =>
  routines.length === 0
    ? []
    : [
        { value: ALL_ROUTINES, label: ALL_ROUTINES_LABEL },
        ...routines.map(({ routineId, name }) => ({ value: routineId, label: name })),
        { value: NO_ROUTINE, label: NO_ROUTINE_LABEL },
      ]

export const backlogFilterOf = ({
  choice,
  routines,
}: {
  choice: string
  routines: readonly Pick<Routine, 'routineId' | 'name'>[]
}): { routineId: string | null | undefined; name: string | undefined } => {
  const routineId = routineFilterOf(choice)
  if (routineId === undefined) return { routineId, name: undefined }
  if (routineId === null) return { routineId, name: 'items without a routine' }
  return {
    routineId,
    name: routines.find((routine) => routine.routineId === routineId)?.name ?? 'this routine',
  }
}
