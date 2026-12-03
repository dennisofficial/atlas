import { railPositionsOf } from '@dltech/atlas-client/transcript'

export const RAIL_FALLBACK_MARK_GAP_PX = 72

const markGapOf = (offsets: readonly number[]): number => {
  const first = offsets[0]
  const last = offsets[offsets.length - 1]
  if (first === undefined || last === undefined || offsets.length < 2) {
    return RAIL_FALLBACK_MARK_GAP_PX
  }
  const gap = (last - first) / (offsets.length - 1)
  return gap > 0 ? gap : RAIL_FALLBACK_MARK_GAP_PX
}

export function railMarkPositionsOf(params: {
  offsets: readonly (number | null)[]
  total: number
}): number[] {
  if (params.total <= 0) return params.offsets.map(() => 0)
  const placed = params.offsets.flatMap((offset) => (offset === null ? [] : [offset]))
  const gap = markGapOf(placed)
  const floor = -gap * (params.offsets.length - placed.length)
  let next = floor
  const resolved = params.offsets.map((offset) => {
    if (offset !== null) return offset
    const estimate = next
    next += gap
    return estimate
  })
  return railPositionsOf({
    offsets: resolved.map((offset) => offset - floor),
    total: params.total - floor,
  })
}
