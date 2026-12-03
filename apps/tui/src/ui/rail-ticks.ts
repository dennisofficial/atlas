import { railPositionsOf, railRowsOf, type PromptMark } from '@dltech/atlas-client/transcript'

export type RailTick = {
  key: string
  preview: string
  row: number
  inView: boolean
}

/**
 * One tick per operator message, placed at its share of the content height. Two messages can round
 * to the same row, and the row then shows the one whose block the reader can see.
 */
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
  const bottom = args.scrollTop + args.rows
  const ticks = new Map<number, RailTick>()

  args.marks.forEach((mark, index) => {
    const row = rows[index]
    const offset = args.offsets[index]
    if (row === undefined || offset === undefined) return

    const tick: RailTick = {
      key: mark.key,
      preview: mark.preview,
      row,
      inView: offset >= args.scrollTop && offset < bottom,
    }
    const held = ticks.get(row)
    if (held === undefined || (!held.inView && tick.inView)) ticks.set(row, tick)
  })

  return [...ticks.values()].sort((left, right) => left.row - right.row)
}
