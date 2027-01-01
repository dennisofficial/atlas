import { useState } from 'react'

import { EKpiBetter } from '@dltech/atlas-core'
import type { RoutineKpi } from '@dltech/atlas-protocol'

import { RoutineKpiSection } from './routine-kpi-section'

const pointsOf = (values: readonly number[]): RoutineKpi['points'] =>
  values.map((value, index) => ({
    at: `2026-12-${String(index + 1).padStart(2, '0')}T08:00:00.000Z`,
    value,
  }))

const findings: RoutineKpi = {
  key: 'findings',
  label: 'High-severity dependency findings',
  unit: '',
  better: EKpiBetter.Lower,
  target: null,
  points: pointsOf([44, 43, 43, 40, 38, 39, 36, 35, 35, 29]),
}

const outdated: RoutineKpi = {
  key: 'outdated',
  label: 'Outdated direct dependencies',
  unit: '',
  better: EKpiBetter.Lower,
  target: 10,
  points: pointsOf([34, 33, 29, 28, 28, 25, 21, 21, 21, 19]),
}

const ciTime: RoutineKpi = {
  key: 'ci-time',
  label: 'CI time on a PR',
  unit: 'min',
  better: EKpiBetter.Lower,
  target: 5,
  points: pointsOf([5.9, 6.1, 6.4, 7.6]),
}

const unread: RoutineKpi = { ...ciTime, points: [] }

const single: RoutineKpi = { ...outdated, points: pointsOf([19]) }

const long: RoutineKpi = {
  key: 'review-time',
  label: 'Median time from a push to the first useful review comment on a pull request',
  unit: 'min',
  better: EKpiBetter.Lower,
  target: 15,
  points: pointsOf([1240, 1180, 1186]),
}

const meta = {
  title: 'App/Routines/KPIs',
  parameters: { layout: 'fullscreen' },
}

export default meta

function Page({ initial }: { initial: readonly RoutineKpi[] }) {
  const [kpis, setKpis] = useState(initial)
  const handleRemove = (key: string) => setKpis(kpis.filter((kpi) => kpi.key !== key))
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6 bg-background px-4 py-5 text-foreground sm:px-6">
      <p className="text-xs text-muted-foreground">
        Run now starts immediately, off schedule, and leaves the next run where it is.
      </p>
      <RoutineKpiSection kpis={kpis} onRemove={handleRemove} />
      <h2 className="text-xs text-muted-foreground">Backlog</h2>
    </div>
  )
}

export const None = { render: () => <Page initial={[]} /> }

export const NoReading = { render: () => <Page initial={[unread]} /> }

export const OneReading = { render: () => <Page initial={[single]} /> }

export const Several = { render: () => <Page initial={[findings, outdated, ciTime]} /> }

export const Mixed = { render: () => <Page initial={[findings, single, unread]} /> }

export const LongLabel = { render: () => <Page initial={[long, outdated]} /> }
