import { normalizedArea, overlappingPathOf } from './area'
import { type BacklogRefusal, EBacklogRefusal } from './change'
import { type BacklogActor, backlogEntryOf, EBacklogEntryKind } from './entry'
import {
  type BacklogItem,
  EBacklogState,
  hasOpenPullRequest,
  isActiveBacklogState,
  isClosedBacklogState,
} from './item'
import type { BacklogStep } from './step-result'

export type BacklogBoard = {
  others: readonly BacklogItem[]
  limit: number | null
}

export const occupiesArea = (item: BacklogItem): boolean => {
  if (item.state === EBacklogState.InProgress) return true
  return !isClosedBacklogState(item.state) && hasOpenPullRequest(item)
}

const overlapOf = (args: {
  board: BacklogBoard
  sessionId: string
  area: readonly string[]
}): BacklogRefusal | undefined => {
  for (const other of args.board.others) {
    if (other.sessionId === args.sessionId || !occupiesArea(other)) continue
    const path = overlappingPathOf({ area: args.area, claimed: other.area })
    if (path !== undefined) return { kind: EBacklogRefusal.Overlap, other, path }
  }
  return undefined
}

const overLimitOf = (args: {
  item: BacklogItem
  board: BacklogBoard
}): BacklogRefusal | undefined => {
  const { limit, others } = args.board
  if (limit === null || isActiveBacklogState(args.item.state)) return undefined
  const active = others.filter((other) => isActiveBacklogState(other.state)).length
  return active < limit ? undefined : { kind: EBacklogRefusal.OverLimit, limit }
}

const stateRefusalOf = (args: {
  item: BacklogItem
  sessionId: string
}): BacklogRefusal | undefined => {
  const { item, sessionId } = args
  if (item.sessionId !== null && item.sessionId !== sessionId) return { kind: EBacklogRefusal.Held }
  if (isClosedBacklogState(item.state)) return { kind: EBacklogRefusal.Closed }
  if (item.state === EBacklogState.NeedsDecision) return { kind: EBacklogRefusal.Undecided }
  return undefined
}

const sameArea = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((path) => right.includes(path))

export const claimBacklogItem = (args: {
  item: BacklogItem
  sessionId: string
  area?: readonly string[] | undefined
  board: BacklogBoard
  by: BacklogActor
  at: string
}): BacklogStep => {
  const { item, sessionId, board, by, at } = args
  const isHolder = item.sessionId === sessionId
  const area = args.area === undefined ? item.area : normalizedArea(args.area)
  if (isHolder && sameArea(area, item.area)) return { ok: true, item, entries: [] }
  const refusal =
    stateRefusalOf({ item, sessionId }) ??
    overLimitOf({ item, board }) ??
    overlapOf({ board, sessionId, area })
  if (refusal !== undefined) return { ok: false, refusal }
  const note = area.length === 0 ? null : area.join(', ')
  return {
    ok: true,
    item: {
      ...item,
      state: item.state === EBacklogState.Found ? EBacklogState.InProgress : item.state,
      sessionId,
      lastSessionId: sessionId,
      claimedAt: isHolder ? item.claimedAt : at,
      area,
      updatedAt: at,
    },
    entries: [backlogEntryOf({ kind: EBacklogEntryKind.Claimed, by, sessionId, note, at })],
  }
}
