import { EBacklogState, isClosedBacklogState } from '@dltech/atlas-core'
import type { BacklogItemSummary } from '@dltech/atlas-protocol'

export type BacklogActions = {
  start: boolean
  release: boolean
  drop: boolean
  reopen: boolean
}

export const backlogActionsOf = (
  item: Pick<BacklogItemSummary, 'state' | 'sessionId'>,
): BacklogActions => {
  const closed = isClosedBacklogState(item.state)
  const held = item.sessionId !== null
  return {
    start: !closed && !held && item.state !== EBacklogState.NeedsDecision,
    release: !closed && held,
    drop: !closed,
    reopen: closed,
  }
}
