import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import {
  KpiCard,
  KpiCardPlaceholder,
  KpiFenceProvider,
  type KpiCardItem,
  type ReadKpiFence,
} from '../kpi-card'
import { MessageResponse } from '../message-response'

const ciTime: KpiCardItem = {
  label: 'CI time on a PR',
  value: '6.7',
  suffix: ' min',
  change: '↓ 0.4 better',
  isGood: true,
  target: 'target ≤ 5',
  trend: [1, 0.25, 0],
  summary: 'CI time on a PR: 6.7 min, down 0.4, better, target at most 5 min',
}

const first: KpiCardItem = {
  ...ciTime,
  change: 'first reading',
  isGood: null,
  target: null,
  trend: [],
}

const cardOf = (kpis: KpiCardItem[]) => renderToStaticMarkup(<KpiCard kpis={kpis} />)

const tilesOf = (html: string): number => html.split('data-slot="kpi"').length - 1

describe('KpiCard', () => {
  it('shows the label, value, change, target and a trend line', () => {
    const html = cardOf([ciTime])

    for (const text of ['CI time on a PR', '6.7', ' min', '↓ 0.4 better', 'target ≤ 5']) {
      expect(html).toContain(text)
    }
    expect(html).toContain(`aria-label="${ciTime.summary}"`)
    expect(html).toContain('<polyline points="0,2 32,17 64,22"')
  })

  it('draws no line for a single reading', () => {
    expect(cardOf([first])).not.toContain('<polyline')
  })

  it('colours the change by its verdict, and leaves a neutral one quiet', () => {
    expect(cardOf([ciTime])).toContain('text-success')
    expect(cardOf([{ ...ciTime, isGood: false }])).toContain('text-destructive')
    expect(cardOf([first])).not.toMatch(/text-(success|destructive)/)
  })

  it('keeps a long label on one line and readable on hover', () => {
    const label = 'Time from a push to the first useful review comment on a pull request'
    const html = cardOf([{ ...ciTime, label }])

    expect(html).toContain(`title="${label}"`)
    expect(html).toContain('truncate')
  })

  it('draws one tile for each KPI, and the placeholder draws the same number', () => {
    expect(tilesOf(cardOf([ciTime, first, ciTime]))).toBe(3)
    expect(tilesOf(renderToStaticMarkup(<KpiCardPlaceholder count={3} />))).toBe(3)
    expect(tilesOf(renderToStaticMarkup(<KpiCardPlaceholder count={1} />))).toBe(1)
  })
})

describe('KpiCard rows', () => {
  const rowsOf = (kpis: KpiCardItem[], actionOf?: (index: number) => React.ReactNode) =>
    renderToStaticMarkup(<KpiCard variant="rows" kpis={kpis} actionOf={actionOf} />)

  const signed: KpiCardItem = { ...ciTime, delta: '−0.4' }

  it('shows the label, target, value and signed change in one frameless row', () => {
    const html = rowsOf([signed])

    for (const text of ['CI time on a PR', 'target ≤ 5', '6.7', ' min', '−0.4']) {
      expect(html).toContain(text)
    }
    expect(html).not.toContain('↓ 0.4 better')
    expect(html).not.toContain('data-slot="card"')
    expect(html).toContain(`aria-label="${ciTime.summary}"`)
    expect(tilesOf(html)).toBe(1)
  })

  it('falls back to the change words without a signed change', () => {
    expect(rowsOf([ciTime])).toContain('↓ 0.4 better')
  })

  it('draws the line and its last point in the colour of the verdict', () => {
    const good = rowsOf([signed])
    const bad = rowsOf([{ ...signed, isGood: false }])

    expect(good).toContain('<polyline')
    expect(good).toContain('data-slot="kpi-last-point"')
    expect(good.split('text-success').length - 1).toBe(2)
    expect(bad.split('text-destructive').length - 1).toBe(2)
  })

  it('draws no line for a single reading', () => {
    const html = rowsOf([{ ...first, delta: 'first reading' }])

    expect(html).toContain('first reading')
    expect(html).not.toContain('<polyline')
    expect(html).not.toMatch(/text-(success|destructive)/)
  })

  it('lets a long label wrap', () => {
    const label = 'Time from a push to the first useful review comment on a pull request'

    expect(rowsOf([{ ...signed, label }])).not.toContain('truncate')
  })

  it('puts the action of each row beside it, outside the spoken reading', () => {
    const html = rowsOf([signed, signed], (index) => <button type="button">Remove {index}</button>)

    expect(tilesOf(html)).toBe(2)
    expect(html.split('<button').length - 1).toBe(2)
    expect(html).not.toMatch(/role="img"[^>]*>(?:(?!<\/div>).)*<button/)
  })
})

const readStub: ReadKpiFence = ({ source, closed }) => {
  if (source.startsWith('good')) return { kpis: [ciTime] }
  return closed ? null : { pending: 2 }
}

const replyOf = (args: { markdown: string; streaming?: boolean }) =>
  renderToStaticMarkup(
    <KpiFenceProvider read={readStub}>
      <MessageResponse isAnimating={args.streaming === true}>{args.markdown}</MessageResponse>
    </KpiFenceProvider>,
  )

describe('a kpi fence in a reply', () => {
  it('draws the card in place of the code', () => {
    const html = replyOf({ markdown: '```kpi\ngood\n```' })

    expect(html).toContain('data-slot="kpi-card"')
    expect(html).not.toContain('data-slot="code-block"')
  })

  it('falls back to a code block when the body cannot be read', () => {
    const html = replyOf({ markdown: '```kpi\nbroken\n```' })

    expect(html).toContain('data-slot="code-block"')
    expect(html).not.toContain('data-slot="kpi-card"')
  })

  it('holds the place of the card while the fence is still open', () => {
    const html = replyOf({ markdown: '```kpi\n[{"label":', streaming: true })

    expect(tilesOf(html)).toBe(2)
    expect(html).toContain('aria-busy="true"')
    expect(html).not.toContain('data-slot="code-block"')
  })

  it('stays a code block where nothing can read it', () => {
    const html = renderToStaticMarkup(<MessageResponse>{'```kpi\ngood\n```'}</MessageResponse>)

    expect(html).toContain('data-slot="code-block"')
  })
})
