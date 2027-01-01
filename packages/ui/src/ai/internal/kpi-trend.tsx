import { cn } from 'cn'

const TREND_WIDTH = 64
const TREND_HEIGHT = 24
const TREND_INSET = 2

export const changeClassOf = (isGood: boolean | null): string => {
  if (isGood === null) return 'text-muted-foreground'
  return isGood ? 'text-success' : 'text-destructive'
}

const trendPlacesOf = (trend: readonly number[]): { x: number; y: number }[] =>
  trend.map((height, index) => {
    const x = (index / (trend.length - 1)) * TREND_WIDTH
    const y = TREND_INSET + (1 - height) * (TREND_HEIGHT - TREND_INSET * 2)
    return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 }
  })

export function KpiTrend({
  trend,
  className,
  marksLast = false,
}: {
  trend: readonly number[]
  className: string
  marksLast?: boolean
}) {
  if (trend.length < 2) return null
  const places = trendPlacesOf(trend)
  const last = places[places.length - 1]
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${TREND_WIDTH} ${TREND_HEIGHT}`}
      preserveAspectRatio="none"
      className={cn('h-6 overflow-visible', className)}
    >
      <polyline
        points={places.map(({ x, y }) => `${x},${y}`).join(' ')}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      {marksLast && last !== undefined ? (
        <path
          data-slot="kpi-last-point"
          d={`M${last.x} ${last.y}h0`}
          stroke="currentColor"
          strokeWidth={5}
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      ) : null}
    </svg>
  )
}
