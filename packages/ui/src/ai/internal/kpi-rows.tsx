import { cn } from 'cn'
import type { ReactNode } from 'react'

import type { KpiCardItem } from './kpi-fence-context'
import { changeClassOf, KpiTrend } from './kpi-trend'

export type KpiRowAction = (index: number) => ReactNode

function KpiRow({ kpi, action }: { kpi: KpiCardItem; action: ReactNode }) {
  const hasTrend = kpi.trend.length >= 2
  const tone = changeClassOf(kpi.isGood)
  return (
    <li data-slot="kpi" className="col-span-full grid grid-cols-subgrid items-center">
      <div
        role="img"
        aria-label={kpi.summary}
        className="col-span-4 grid min-h-11 grid-cols-subgrid items-center py-2"
      >
        <p className="min-w-0 text-sm wrap-break-word">
          {kpi.label}
          {kpi.target === null ? null : (
            <>
              {' '}
              <span className="text-xs whitespace-nowrap text-muted-foreground">{kpi.target}</span>
            </>
          )}
        </p>
        <p className="justify-self-end text-base font-medium whitespace-nowrap tabular-nums">
          {kpi.value}
          <span className="text-xs font-normal text-muted-foreground">{kpi.suffix}</span>
        </p>
        <span
          className={cn(
            'justify-self-end text-xs whitespace-nowrap tabular-nums',
            !hasTrend && 'col-span-2',
            tone,
          )}
        >
          {kpi.delta ?? kpi.change}
        </span>
        {hasTrend ? (
          <KpiTrend trend={kpi.trend} marksLast className={cn('w-14 @md:w-20', tone)} />
        ) : null}
      </div>
      {action}
    </li>
  )
}

export function KpiRows({
  kpis,
  actionOf,
}: {
  kpis: readonly KpiCardItem[]
  actionOf?: KpiRowAction | undefined
}) {
  return (
    <ul
      data-slot="kpi-rows"
      className={cn(
        '@container grid gap-x-3 divide-y divide-border',
        actionOf === undefined
          ? 'grid-cols-[minmax(0,1fr)_auto_auto_auto]'
          : 'grid-cols-[minmax(0,1fr)_auto_auto_auto_auto]',
      )}
    >
      {kpis.map((kpi, index) => (
        <KpiRow key={index} kpi={kpi} action={actionOf?.(index)} />
      ))}
    </ul>
  )
}
