import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { EKpiBetter } from '@dltech/atlas-core'
import type { RoutineKpi } from '@dltech/atlas-protocol'

import { KpiSection } from '../kpi-section'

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
  renderToStaticMarkup(
    <KpiSection kpis={kpis} emptyWords="No readings yet." showTargets onRemove={() => undefined} />,
  )

describe('KpiSection', () => {
  it('renders nothing for an API that sends none, and says when there are none', () => {
    expect(render(undefined)).toBe('')
    expect(render([])).toContain('No readings yet.')
  })

  it('shows each KPI as a row with its reading, change and target', () => {
    const html = render([findings, unread])

    for (const text of [
      'KPIs',
      'Change from previous reading',
      'High-severity dependency findings',
      'target ≤ 0',
      '29',
      '−6',
      'Outdated direct dependencies',
      'No readings yet',
    ]) {
      expect(html).toContain(text)
    }
    expect(html.split('<li').length - 1).toBe(2)
  })

  it('offers the actions of each KPI by name', () => {
    const html = render([findings, unread])

    expect(html).toContain('aria-label="Actions for High-severity dependency findings"')
    expect(html).toContain('aria-label="Actions for Outdated direct dependencies"')
  })

  it('has no targets and no actions where they are not asked for', () => {
    const html = renderToStaticMarkup(<KpiSection kpis={[findings]} emptyWords="None." />)

    expect(html).not.toContain('target ≤ 0')
    expect(html).not.toContain('Actions for')
  })
})
