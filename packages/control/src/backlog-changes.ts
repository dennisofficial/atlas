import { type BacklogChange, EBacklogChange, EBacklogState } from '@dltech/atlas-core'
import type { BacklogTargetState, BacklogUpdateInput } from '@dltech/atlas-protocol'

const stateChangeOf = (to: BacklogTargetState): BacklogChange => {
  switch (to.state) {
    case EBacklogState.Dropped:
      return { type: EBacklogChange.Drop, reason: to.reason }
    case EBacklogState.Shipped:
      return { type: EBacklogChange.Ship, note: to.note }
    case EBacklogState.Found:
      return { type: EBacklogChange.Reopen, note: to.note }
  }
}

export const backlogChangesOf = (
  update: Omit<BacklogUpdateInput, 'projectId' | 'number' | 'place'>,
): readonly BacklogChange[] => {
  const { to, ...fields } = update
  const edited = Object.values(fields).some((field) => field !== undefined)
  return [
    ...(edited ? [{ type: EBacklogChange.Edit as const, fields }] : []),
    ...(to === undefined ? [] : [stateChangeOf(to)]),
  ]
}
