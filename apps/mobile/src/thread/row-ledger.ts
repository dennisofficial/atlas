import type { ThreadRow } from './row-types'
import type { AnchoredRow } from './spawn-rows'
import { type Building, workRowOf } from './work-rows'

export type RowLedger = {
  rows: readonly AnchoredRow[]
  anchor: () => string | undefined
  moveTo: (at: string | undefined) => void
  openWork: () => Building
  closeWork: () => void
  endTurn: (turn: { endedAt: string; durationMs: number }) => void
  add: (row: ThreadRow) => void
}

export function createRowLedger(): RowLedger {
  const rows: AnchoredRow[] = []
  let anchor: string | undefined
  let building: Building | null = null

  const closeWork = () => {
    if (building === null) return
    if (building.items.length > 0) rows.push({ row: workRowOf({ building }), at: building.at })
    building = null
  }

  return {
    rows,
    anchor: () => anchor,
    moveTo: (at) => {
      anchor = at ?? anchor
    },
    openWork: () => {
      building ??= {
        items: [],
        at: anchor,
        startedAt: undefined,
        endedAt: undefined,
        durationMs: undefined,
        running: false,
      }
      return building
    },
    closeWork,
    endTurn: (turn) => {
      if (building === null) return
      building.endedAt = turn.endedAt
      building.durationMs = turn.durationMs
      building.running = false
      closeWork()
    },
    add: (row) => {
      closeWork()
      rows.push({ row, at: anchor })
    },
  }
}
