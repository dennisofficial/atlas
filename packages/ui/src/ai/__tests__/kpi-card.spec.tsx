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
