import type { RailPromptMark } from '@dltech/atlas-client/stream'
import { railFocusOf, railPositionsOf, railRowsOf } from '@dltech/atlas-client/transcript'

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
  marks: readonly RailPromptMark[]
  offsets: readonly number[]
  total: number
  scrollTop: number
  rows: number
}): RailTick[] {
  if (args.rows <= 0) return []

  const unloaded = args.marks.filter((mark) => !mark.loaded).length
  const band = Math.min(unloaded, Math.max(0, Math.floor(args.rows / 2)), args.rows - 1)
  const rows = railRowsOf({
    positions: railPositionsOf({ offsets: args.offsets, total: args.total }),
    rows: args.rows - band,
  })
  const focus = railFocusOf({
    offsets: args.offsets,
    anchor: args.scrollTop + args.rows * READER_SHARE,
  })
  const ticks = new Map<number, RailTick>()
  let rank = 0

  args.marks.forEach((mark, index) => {
    const row = mark.loaded ? band + (rows[index] ?? 0) : Math.floor((rank++ * band) / unloaded)
    const lit = mark.loaded ? (focus[index] ?? 0) : 0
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
