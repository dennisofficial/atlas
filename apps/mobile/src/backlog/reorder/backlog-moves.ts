import { type BacklogMove, backlogMoveOf, movedItems } from '@dltech/atlas-client/backlog'
import type { BacklogItemSummary, BacklogOutcome } from '@dltech/atlas-protocol'

export const BACKLOG_MOVE_FAILED = 'The new order could not be saved.'

export type TSaveBacklogMove = (move: BacklogMove) => Promise<BacklogOutcome>

export const createBacklogMoves = ({
  save,
  onOrder,
  onFailure,
}: {
  save: TSaveBacklogMove
  onOrder: (items: readonly BacklogItemSummary[]) => void
  onFailure: (message: string | null) => void
}) => {
  let latest = 0
  const run = async ({
    items,
    number,
    to,
  }: {
    items: readonly BacklogItemSummary[]
    number: number
    to: number
  }): Promise<void> => {
    const move = backlogMoveOf({ numbers: items.map((item) => item.number), number, to })
    if (move === undefined) return
    latest += 1
    const sequence = latest
    const handleRefused = (message: string) => {
      if (sequence !== latest) return
      onOrder(items)
      onFailure(message)
    }
    onFailure(null)
    onOrder(movedItems({ items, move }))
    try {
      const outcome = await save(move)
      if (!outcome.ok) handleRefused(outcome.message)
    } catch {
      handleRefused(BACKLOG_MOVE_FAILED)
    }
  }
  return { run }
}
