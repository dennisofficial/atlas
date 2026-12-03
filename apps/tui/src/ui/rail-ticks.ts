import type { RailPromptMark } from '@dltech/atlas-client/stream'
import { railPositionsOf, railRowsOf } from '@dltech/atlas-client/transcript'

export type RailTick = {
  key: string
  preview: string
  row: number
  inView: boolean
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
  const bottom = args.scrollTop + args.rows
  const ticks = new Map<number, RailTick>()
  let rank = 0

  args.marks.forEach((mark, index) => {
    const offset = args.offsets[index]
    if (offset === undefined) return

    const row = mark.loaded ? band + (rows[index] ?? 0) : Math.floor((rank++ * band) / unloaded)
    const tick: RailTick = {
      key: mark.key,
      preview: mark.preview,
      row,
      inView: mark.loaded && offset >= args.scrollTop && offset < bottom,
    }
    const held = ticks.get(row)
    if (held === undefined || (!held.inView && tick.inView)) ticks.set(row, tick)
  })

  return [...ticks.values()].sort((left, right) => left.row - right.row)
}
