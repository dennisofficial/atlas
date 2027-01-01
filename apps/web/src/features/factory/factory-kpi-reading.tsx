import { routineKpiViewOf } from '@dltech/atlas-core'
import type { RoutineKpi } from '@dltech/atlas-protocol'
import { changeClassOf, KpiTrend } from '@dltech/atlas-ui/ai/kpi-card'
import { cn } from '@dltech/atlas-ui/lib/utils'

export function FactoryKpiReading({ kpi }: { kpi: RoutineKpi | null }) {
  if (kpi === null || kpi.points.length === 0) {
    return <span className="shrink-0 text-xs text-foreground/70">No readings yet</span>
  }
  const view = routineKpiViewOf(kpi)
  const tone = changeClassOf(view.isGood)
  return (
    <span
      role="img"
      aria-label={view.summary}
      className="flex shrink-0 items-center gap-2 tabular-nums sm:gap-4"
    >
      <span className="text-base font-medium">
        {view.value}
        <span className="text-[13px] font-normal text-foreground/75">{view.suffix}</span>
      </span>
      {kpi.points.length < 2 ? null : (
        <span className={cn('flex items-center gap-2 text-[13px] sm:gap-4', tone)}>
          <span className="min-w-7 text-end sm:min-w-10">{view.delta}</span>
          <KpiTrend trend={view.trend} marksLast className="w-14 shrink-0 sm:w-20" />
        </span>
      )}
    </span>
  )
}
