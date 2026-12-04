import type { PodUsagePoint } from '@dltech/atlas-session-details'

const FULL_PERCENT = 100
const STROKE_INSET = 1

export const sparklinePointsOf = (args: {
  points: readonly PodUsagePoint[]
  windowMs: number
  width: number
  height: number
}): string => {
  const { points, windowMs, width, height } = args
  const latest = points.at(-1)
  if (latest === undefined) return ''
  const start = latest.at - windowMs
  const visible = points.filter((point) => point.at >= start)
  const drawn = visible.length === 1 ? [latest, latest] : visible
  const usable = height - STROKE_INSET * 2
  return drawn
    .map((point) => {
      const x = ((point.at - start) / windowMs) * width
      const y = STROKE_INSET + usable * (1 - point.percent / FULL_PERCENT)
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
}
