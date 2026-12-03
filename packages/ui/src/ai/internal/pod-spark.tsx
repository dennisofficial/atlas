'use client'

import { ChartContainer, type ChartConfig } from '#components/chart'
import { Area, AreaChart, YAxis } from 'recharts'

import { POD_SPARK_DOMAIN, podSparkMarksPoints, type PodSparkPoint } from './pod-spark-domain'

const SPARK_CONFIG = {
  percent: { label: 'Usage', color: 'var(--muted-foreground)' },
} satisfies ChartConfig

export interface PodRowSparkProps {
  points: readonly PodSparkPoint[]
  label: string
}

export function PodRowSpark({ points, label }: PodRowSparkProps) {
  return (
    <div data-slot="pod-row-spark" className="h-4.5 w-14 shrink-0">
      {points.length === 0 ? null : (
        <ChartContainer
          config={SPARK_CONFIG}
          className="aspect-auto h-full w-full"
          initialDimension={{ width: 56, height: 18 }}
          role="img"
          aria-label={label}
        >
          <AreaChart data={[...points]} margin={{ top: 1, right: 1, bottom: 1, left: 1 }}>
            <YAxis hide domain={[POD_SPARK_DOMAIN[0], POD_SPARK_DOMAIN[1]]} />
            <Area
              dataKey="percent"
              type="monotone"
              stroke="var(--color-percent)"
              strokeWidth={1.5}
              fill="var(--color-percent)"
              fillOpacity={0.12}
              dot={podSparkMarksPoints(points)}
              isAnimationActive={false}
            />
          </AreaChart>
        </ChartContainer>
      )}
    </div>
  )
}
