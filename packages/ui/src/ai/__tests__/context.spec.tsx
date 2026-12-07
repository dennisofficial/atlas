import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import {
  Context,
  ContextBreakdown,
  breakdownPercentOf,
  contextPercent,
  contextToneClassOf,
  contextUsageLabelOf,
  EContextRingTone,
  formatTokens,
} from '../context'

const NEUTRAL = EContextRingTone.Neutral

describe('Context', () => {
  it('computes the usage percentage', () => {
    expect(contextPercent({ used: 50_000, limit: 200_000 })).toBe(25)
    expect(contextPercent({ used: 1, limit: 3 })).toBe(33)
  })

  it('clamps to 100 and tolerates a zero limit', () => {
    expect(contextPercent({ used: 300, limit: 200 })).toBe(100)
    expect(contextPercent({ used: 10, limit: 0 })).toBeNull()
  })

  it('has no percentage before a call reported usage', () => {
    expect(contextPercent({ used: null, limit: 200_000 })).toBeNull()
  })

  it('formats token counts', () => {
    expect(formatTokens(950)).toBe('950')
    expect(formatTokens(12_400)).toBe('12.4k')
    expect(formatTokens(1_000_000)).toBe('1.0M')
  })

  it('shows only the percentage in the trigger and names it for screen readers', () => {
    const html = renderToStaticMarkup(<Context used={50_000} limit={200_000} tone={NEUTRAL} />)

    expect(html.replace(/<[^>]+>/g, '').trim()).toBe('25%')
    expect(html).toContain('aria-label="25% of context used"')
  })

  it('draws a ring beside the percentage', () => {
    const html = renderToStaticMarkup(<Context used={50_000} limit={200_000} tone={NEUTRAL} />)

    expect(html).toContain('data-slot="context-ring"')
    expect(html).toContain('stroke-dasharray')
  })

  it('draws an empty ring when nothing measured the window', () => {
    const html = renderToStaticMarkup(
      <Context used={null} limit={200_000} tone={EContextRingTone.Unknown} />,
    )

    expect(html).toContain('data-slot="context-ring"')
    expect(html).not.toContain('stroke-dasharray')
  })

  it('colours the ring by the tone it is given', () => {
    expect(contextToneClassOf(EContextRingTone.Unknown)).toBe('text-muted-foreground')
    expect(contextToneClassOf(EContextRingTone.Neutral)).toBe('text-foreground')
    expect(contextToneClassOf(EContextRingTone.Warning)).toBe('text-warning')
    expect(contextToneClassOf(EContextRingTone.Danger)).toBe('text-destructive')
  })

  it('paints the ring with the tone, not the percent', () => {
    const html = renderToStaticMarkup(
      <Context used={412_000} limit={1_000_000} tone={EContextRingTone.Danger} />,
    )

    expect(html).toContain('text-destructive')
    expect(html.replace(/<[^>]+>/g, '').trim()).toBe('41%')
  })

  it('explains the colour with the caption in the hover card', () => {
    expect(
      contextUsageLabelOf({
        used: 412_000,
        limit: 1_000_000,
        caption: '412k of 1M, red from 400k',
      }),
    ).toBe('412k of 1M, red from 400k')
  })

  it('falls back to used over limit without a caption', () => {
    expect(contextUsageLabelOf({ used: 50_000, limit: 200_000, caption: null })).toBe(
      '50.0k / 200.0k',
    )
  })

  it('says not measured yet even with a caption', () => {
    expect(contextUsageLabelOf({ used: null, limit: 200_000, caption: 'ignored' })).toBe(
      'not measured yet / 200.0k',
    )
  })

  it('shows an em dash and says so when nothing measured the window', () => {
    const html = renderToStaticMarkup(
      <Context used={null} limit={200_000} tone={EContextRingTone.Unknown} />,
    )

    expect(html.replace(/<[^>]+>/g, '').trim()).toBe('—')
    expect(html).toContain('Context not measured yet')
  })

  it('says the split is estimated and draws each row with its share of the window', () => {
    const html = renderToStaticMarkup(
      <ContextBreakdown
        rows={[
          { label: 'System prompt', tokens: 6_200 },
          { label: 'Tools', tokens: 14_800 },
        ]}
        limit={200_000}
      />,
    )

    expect(html).toContain('Estimated')
    expect(html).toContain('System prompt')
    expect(html).toContain('6.2k, 3%')
    expect(html).toContain('14.8k, 7%')
  })

  it('shows no estimate caption without a breakdown', () => {
    const html = renderToStaticMarkup(<ContextBreakdown rows={[]} limit={200_000} />)

    expect(html).not.toContain('Estimated')
  })

  it('computes a row share of the window and tolerates an empty window', () => {
    expect(breakdownPercentOf({ tokens: 6_200, limit: 200_000 })).toBe(3)
    expect(breakdownPercentOf({ tokens: 100, limit: 0 })).toBe(0)
  })
})
