'use client'

import { cn } from 'cn'

import { Card, CardRow } from '#components/card'
import { Skeleton } from '#components/skeleton'
import type { KpiCardItem } from './internal/kpi-fence-context'

export {
  KpiFenceProvider,
  type KpiCardItem,
  type KpiFenceReading,
  type ReadKpiFence,
} from './internal/kpi-fence-context'

const TREND_WIDTH = 64
const TREND_HEIGHT = 24
const TREND_INSET = 2

const FRAME_WIDTHS = [
  'grid-cols-[minmax(0,24rem)]',
  'grid-cols-[minmax(0,36rem)]',
  'grid-cols-[minmax(0,48rem)]',
]
const COLUMNS = ['', '@md:grid-cols-2', '@xl:grid-cols-3']
const ROWS_TO_COLUMNS = ['', '@md:divide-x @md:divide-y-0', '@xl:divide-x @xl:divide-y-0']

const trendPointsOf = (trend: readonly number[]): string =>
  trend
    .map((height, index) => {
      const x = (index / (trend.length - 1)) * TREND_WIDTH
      const y = TREND_INSET + (1 - height) * (TREND_HEIGHT - TREND_INSET * 2)
      return `${Math.round(x * 10) / 10},${Math.round(y * 10) / 10}`
    })
    .join(' ')

const changeClassOf = (isGood: boolean | null): string => {
  if (isGood === null) return 'text-muted-foreground'
  return isGood ? 'text-success' : 'text-destructive'
}

function KpiFrame({ count, children }: { count: number; children: React.ReactNode }) {
  const index = Math.min(COLUMNS.length, Math.max(1, count)) - 1
  return (
    <div data-slot="kpi-card" className={cn('my-4 grid max-w-full', FRAME_WIDTHS[index])}>
      <div className="@container">
        <Card size="sm" variant="list">
          <div className={cn('grid divide-y', COLUMNS[index], ROWS_TO_COLUMNS[index])}>
            {children}
          </div>
        </Card>
      </div>
    </div>
  )
}

function KpiTrend({ trend }: { trend: readonly number[] }) {
  if (trend.length < 2) return null
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${TREND_WIDTH} ${TREND_HEIGHT}`}
      preserveAspectRatio="none"
      className="ml-auto h-6 w-16 min-w-0 shrink text-muted-foreground"
    >
      <polyline
        points={trendPointsOf(trend)}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

function KpiTile({ kpi }: { kpi: KpiCardItem }) {
  return (
    <CardRow className="min-w-0">
      <div data-slot="kpi" role="img" aria-label={kpi.summary} className="flex flex-col gap-1">
        <p className="truncate text-xs text-muted-foreground" title={kpi.label}>
          {kpi.label}
        </p>
        <div className="flex h-8 items-center gap-3">
          <p className="max-w-full shrink-0 truncate text-2xl font-semibold tabular-nums">
            {kpi.value}
            <span className="text-sm font-normal text-muted-foreground">{kpi.suffix}</span>
          </p>
          <KpiTrend trend={kpi.trend} />
        </div>
        <p className="truncate text-xs tabular-nums">
          <span className={changeClassOf(kpi.isGood)}>{kpi.change}</span>
          {kpi.target === null ? null : (
            <span className="text-muted-foreground"> · {kpi.target}</span>
          )}
        </p>
      </div>
    </CardRow>
  )
}

export function KpiCard({ kpis }: { kpis: readonly KpiCardItem[] }) {
  return (
    <KpiFrame count={kpis.length}>
      {kpis.map((kpi, index) => (
        <KpiTile key={index} kpi={kpi} />
      ))}
    </KpiFrame>
  )
}

export function KpiCardPlaceholder({ count }: { count: number }) {
  return (
    <KpiFrame count={count}>
      {Array.from({ length: count }, (_, index) => (
        <CardRow key={index} className="min-w-0">
          <div data-slot="kpi" aria-busy="true" className="flex flex-col gap-1">
            <div className="flex h-4 items-center">
              <Skeleton className="h-3 w-24" />
            </div>
            <div className="flex h-8 items-center">
              <Skeleton className="h-6 w-16" />
            </div>
            <div className="flex h-4 items-center">
              <Skeleton className="h-3 w-32" />
            </div>
          </div>
        </CardRow>
      ))}
    </KpiFrame>
  )
}
