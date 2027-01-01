import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { EKpiBetter } from '@dltech/atlas-core'
import type { RoutineKpi } from '@dltech/atlas-protocol'

import { RoutineKpiSection } from '../routine-kpi-section'

const findings: RoutineKpi = {
  key: 'findings',
  label: 'High-severity dependency findings',
  unit: '',
  better: EKpiBetter.Lower,
  target: 0,
  points: [
    { at: '2026-12-31T08:00:00.000Z', value: 35 },
    { at: '2027-01-01T08:00:00.000Z', value: 29 },
  ],
}

const unread: RoutineKpi = {
  ...findings,
  key: 'outdated',
  label: 'Outdated direct dependencies',
  target: null,
  points: [],
}

const render = (kpis: readonly RoutineKpi[] | undefined) =>
  renderToStaticMarkup(<RoutineKpiSection kpis={kpis} onRemove={() => undefined} />)

describe('RoutineKpiSection', () => {
  it('renders nothing for a routine without KPIs, and for an API that sends none', () => {
    expect(render([])).toBe('')
    expect(render(undefined)).toBe('')
  })

  it('shows each KPI as a row with its reading and signed change', () => {
    const html = render([findings, unread])

    for (const text of [
      'KPIs',
      'Change from previous reading',
      'High-severity dependency findings',
      'target ≤ 0',
      '29',
      '−6',
      'Outdated direct dependencies',
      'no reading yet',
    ]) {
      expect(html).toContain(text)
    }
    expect(html.split('data-slot="kpi"').length - 1).toBe(2)
  })

  it('offers the actions of each KPI by name', () => {
    const html = render([findings, unread])

    expect(html).toContain('aria-label="Actions for High-severity dependency findings"')
    expect(html).toContain('aria-label="Actions for Outdated direct dependencies"')
  })
})
