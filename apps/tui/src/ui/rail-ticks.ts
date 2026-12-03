import {
  railFocusOf,
  railPositionsOf,
  railRowsOf,
  type PromptMark,
} from '@dltech/atlas-client/transcript'

import { mixHex } from './colour'
import { theme } from './theme'

export type RailTick = {
  key: string
  text: string
  row: number
  focus: number
  colour: string
}

const READER_SHARE = 1 / 3

export function railTickColour(focus: number): string {
  return mixHex({ from: theme.dim, to: theme.accent, amount: focus })
}

export function railTicksOf(args: {
  marks: readonly PromptMark[]
  offsets: readonly number[]
  total: number
  scrollTop: number
  rows: number
}): RailTick[] {
  if (args.rows <= 0) return []

  const rows = railRowsOf({
    positions: railPositionsOf({ offsets: args.offsets, total: args.total }),
    rows: args.rows,
  })
  const focus = railFocusOf({
    offsets: args.offsets,
    anchor: args.scrollTop + args.rows * READER_SHARE,
  })
  const ticks = new Map<number, RailTick>()

  args.marks.forEach((mark, index) => {
    const row = rows[index]
    const lit = focus[index]
    if (row === undefined || lit === undefined) return

    const tick: RailTick = {
      key: mark.key,
      text: mark.text,
      row,
      focus: lit,
      colour: railTickColour(lit),
    }
    const held = ticks.get(row)
    if (held === undefined || tick.focus > held.focus) ticks.set(row, tick)
  })

  return [...ticks.values()].sort((left, right) => left.row - right.row)
}
