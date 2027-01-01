import type { RoutineKpi } from '@dltech/atlas-protocol'

import { FactoryKpiReading } from './factory-kpi-reading'

export function FactoryJobKpis({ kpis }: { kpis: readonly RoutineKpi[] }) {
  const measured = kpis.some((kpi) => kpi.points.length > 1)
  return (
    <section aria-label="KPIs" className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-medium">KPIs</h2>
        {measured ? (
          <span className="text-xs text-foreground/70">Change from previous reading</span>
        ) : null}
      </div>
      {kpis.length === 0 ? (
        <p className="text-foreground/70">No readings yet. The job can track up to three KPIs.</p>
      ) : (
        <ul className="divide-y divide-border/80">
          {kpis.map((kpi) => (
            <li key={kpi.key} className="flex min-h-11 items-center justify-between gap-3">
              <span className="min-w-0 wrap-anywhere">{kpi.label}</span>
              <FactoryKpiReading kpi={kpi} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
