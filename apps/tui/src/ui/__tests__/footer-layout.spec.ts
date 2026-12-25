import { describe, expect, it } from 'bun:test'

import { EContextTone, EEffort } from '@dltech/atlas-core'

import { EFooterItemReach, type FooterItem } from '../footer-item'
import {
  FOOTER_GUTTER,
  footerLayout,
  instrumentCells,
  readouts,
  UNMEASURED_READING,
  type FooterLayout,
} from '../footer-layout'

const MODEL = 'haiku-4-5'

const at = (width: number): FooterLayout =>
  footerLayout({
    width,
    model: MODEL,
    effort: EEffort.Medium,
    context: { percent: 62, tokensUsed: 124_000, tone: EContextTone.Neutral },
  })

const innerOf = (width: number): number => Math.max(0, width - FOOTER_GUTTER * 2)

const WIDTHS = Array.from({ length: 181 }, (unused, index) => 20 + index)

const widthWhereLost = (present: (layout: FooterLayout) => boolean): number => {
  for (let width = 200; width >= 0; width -= 1) if (!present(at(width))) return width
  return -1
}

const hasTail = (layout: FooterLayout): boolean =>
  layout.instruments.context?.text.includes('124.0k') === true

const hasEffort = (layout: FooterLayout): boolean => layout.instruments.effort !== null

const hasModel = (layout: FooterLayout): boolean => layout.instruments.model !== null

describe('footerLayout at ease', () => {
  it('shows model, effort and the read-out when the terminal is wide', () => {
    const { model, effort, items, context, rows } = at(200).instruments
    expect({ model, effort, items, rows }).toEqual({
      model: MODEL,
      effort: 'med',
      items: [],
      rows: 1,
    })
    expect(context?.text).toBe('124.0k 62%')
  })

  it('rides the fast bolt on the effort segment, so the two drop together', () => {
    const laid = footerLayout({ width: 200, model: MODEL, effort: EEffort.Medium, fast: true })
    expect(laid.instruments.effort).toBe('med ↯')
    expect(
      footerLayout({ width: 200, model: MODEL, effort: EEffort.Medium, fast: false }).instruments
        .effort,
    ).toBe('med')
  })

  it('names the effort without spelling out the word', () => {
    expect(footerLayout({ width: 200, model: MODEL, effort: EEffort.Low }).instruments.effort).toBe(
      'low',
    )
    expect(
      footerLayout({ width: 200, model: MODEL, effort: EEffort.High }).instruments.effort,
    ).toBe('high')
  })

  it('spells out the consequence once the window is under pressure', () => {
    const layout = footerLayout({
      width: 200,
      model: MODEL,
      effort: EEffort.Medium,
      context: { percent: 86, tone: EContextTone.Warning },
    })
    expect(layout.instruments.context?.text).toBe('context 86% — /rotate to rotate')
  })

  it('keeps a high percent quiet while the tone is neutral', () => {
    const layout = footerLayout({
      width: 200,
      model: MODEL,
      context: { percent: 86, tokensUsed: 172_000, tone: EContextTone.Neutral },
    })
    expect(layout.instruments.context?.text).toBe('172.0k 86%')
  })

  it('shows no read-out at all when there is no context to report', () => {
    const layout = footerLayout({ width: 200, model: MODEL })
    expect(layout.instruments.context).toBeNull()
    expect(layout.instruments.effort).toBeNull()
    expect(layout.instruments.model).toBe(MODEL)
  })

  it('says nothing about where you are — the sidebar names the directory', () => {
    expect(Object.keys(at(200).instruments).sort()).toEqual([
      'context',
      'effort',
      'items',
      'model',
      'rows',
    ])
  })
})

describe('footerLayout under pressure', () => {
  it('drops the tail, then effort, then the model, each at the width that no longer fits it', () => {
    expect([hasTail, hasEffort, hasModel].map(widthWhereLost)).toEqual([24, 17, 13])
  })

  it('drops the bolt with the effort it rides on', () => {
    const fastAt = (width: number): FooterLayout =>
      footerLayout({
        width,
        model: MODEL,
        effort: EEffort.Medium,
        fast: true,
        context: { percent: 62, tokensUsed: 124_000, tone: EContextTone.Neutral },
      })
    for (const width of WIDTHS) {
      const effort = fastAt(width).instruments.effort
      if (effort !== null) expect(effort).toBe('med ↯')
    }

    let firstWithoutEffort = -1
    for (let width = 0; width <= 200; width += 1) {
      if (fastAt(width).instruments.effort !== null) {
        firstWithoutEffort = width - 1
        break
      }
    }
    expect(firstWithoutEffort).toBeGreaterThan(0)
    expect(fastAt(firstWithoutEffort).instruments.effort).toBeNull()
    expect(fastAt(firstWithoutEffort).instruments.model).toBe(MODEL)
  })

  it('keeps the percentage read-out through every drop', () => {
    for (const width of WIDTHS) expect(at(width).instruments.context?.text).toContain('62%')
  })

  it('never claims more cells than the width allows', () => {
    for (const width of WIDTHS) {
      expect(at(width).instrumentCells).toBeLessThanOrEqual(innerOf(width))
    }
  })

  it('reports the cells its own instruments take', () => {
    for (const width of WIDTHS) {
      const layout = at(width)
      expect(layout.instrumentCells).toBe(instrumentCells({ instruments: layout.instruments }))
    }
  })

  it('goes silent rather than overrunning a terminal too narrow for even a percentage', () => {
    expect(at(4).instruments).toEqual({
      model: null,
      effort: null,
      items: [],
      context: null,
      rows: 1,
    })
    expect(at(4).instrumentCells).toBe(0)
  })

  it('keeps the warning sentence after the facts have left, then shortens it rung by rung', () => {
    const warned = (width: number): FooterLayout =>
      footerLayout({
        width,
        model: MODEL,
        effort: EEffort.Medium,
        context: { percent: 86, tokensUsed: 172_000, tone: EContextTone.Danger },
      })
    const forms = [
      'context 172.0k 86% — /rotate to rotate',
      'context 172.0k 86%',
      '172.0k 86%',
      '86%',
    ]
    for (const form of forms) {
      const { instruments } = warned(form.length + FOOTER_GUTTER * 2)
      expect(instruments.context?.text).toBe(form)
      expect(instruments.model).toBeNull()
      expect(instruments.effort).toBeNull()
    }
  })
})

const PILLS: readonly FooterItem[] = [
  {
    id: 'pr',
    spans: [{ text: '#123' }],
    reach: EFooterItemReach.Keyboard,
  },
  {
    id: 'shells',
    spans: [{ text: '2 shells' }],
    reach: EFooterItemReach.Keyboard,
  },
]

const withItems = (width: number): FooterLayout =>
  footerLayout({
    width,
    model: MODEL,
    effort: EEffort.Medium,
    items: PILLS,
    context: { percent: 62, tokensUsed: 124_000, tone: EContextTone.Neutral },
  })

const itemIds = (layout: FooterLayout): readonly string[] =>
  layout.instruments.items.map((item) => item.id)

describe('footerLayout carrying items', () => {
  it('shows every pill when the terminal has the room', () => {
    expect(itemIds(withItems(200))).toEqual(['pr', 'shells'])
  })

  it('charges the chips their single-cell gaps and the one lead separator', () => {
    const spelled = instrumentCells({ instruments: withItems(200).instruments })
    const bare = instrumentCells({ instruments: at(200).instruments })
    expect(spelled - bare).toBe(4 + 8 + 1 + 3)
  })

  it('keeps everything on one row while the row fits it all', () => {
    expect(withItems(41).instruments.rows).toBe(1)
    expect(itemIds(withItems(41))).toEqual(['pr', 'shells'])
  })

  it('wraps the pills beneath the facts and the read-out the moment one row runs out', () => {
    const wrapped = withItems(40)
    expect(wrapped.instruments.rows).toBe(2)
    expect(itemIds(wrapped)).toEqual(['pr', 'shells'])
    expect(wrapped.instruments.context?.text).toBe('124.0k 62%')
  })

  it('shortens the read-out on the head row first, pills untouched', () => {
    expect(withItems(25).instruments.context?.text).toBe('124.0k 62%')
    const squeezed = withItems(24)
    expect(squeezed.instruments.rows).toBe(2)
    expect(itemIds(squeezed)).toEqual(['pr', 'shells'])
    expect(squeezed.instruments.context?.text).toBe('62%')
  })

  it('keeps every pill until the head row itself runs out of room', () => {
    const narrowest = withItems(18)
    expect(narrowest.instruments.rows).toBe(2)
    expect(itemIds(narrowest)).toEqual(['pr', 'shells'])
    expect(narrowest.instruments.context?.text).toBe('62%')
    expect(itemIds(withItems(17))).toEqual([])
  })

  it('sheds from the tail of the pill row only when that row alone is too wide', () => {
    const many: readonly FooterItem[] = [
      ...PILLS,
      { id: 'agents', spans: [{ text: 'agents 12' }], reach: EFooterItemReach.Keyboard },
      { id: 'services', spans: [{ text: 'services 3' }], reach: EFooterItemReach.Keyboard },
    ]
    const laid = (width: number): FooterLayout =>
      footerLayout({ width, model: MODEL, effort: EEffort.Medium, items: many })

    expect(itemIds(laid(36))).toEqual(['pr', 'shells', 'agents', 'services'])
    expect(itemIds(laid(30))).toEqual(['pr', 'shells', 'agents'])
  })

  it('always spells the model beside a pill, on whichever row the pill lands', () => {
    for (const width of WIDTHS) {
      const layout = withItems(width)
      if (layout.instruments.items.length === 0) continue

      expect(layout.instruments.model).not.toBeNull()
      expect(layout.instruments.effort).not.toBeNull()
      expect(layout.instruments.context).not.toBeNull()
    }
  })

  it('promises only the model beside a pill — the rest ride along if they were given at all', () => {
    const spare = footerLayout({ width: 200, model: MODEL, items: PILLS })
    expect(itemIds(spare)).toEqual(['pr', 'shells'])
    expect(spare.instruments.model).toBe(MODEL)
    expect(spare.instruments.effort).toBeNull()
    expect(spare.instruments.context).toBeNull()
  })

  it('never claims more cells than the width allows, pills included', () => {
    for (const width of WIDTHS) {
      expect(withItems(width).instrumentCells).toBeLessThanOrEqual(innerOf(width))
    }
  })

  it('spends its cells on the wider of the two rows once wrapped', () => {
    for (const width of WIDTHS) {
      const layout = withItems(width)
      const { instruments } = layout
      if (instruments.rows !== 2) continue

      const head = instrumentCells({ instruments: { ...instruments, items: [], rows: 1 } })
      const tail = instrumentCells({
        instruments: { ...instruments, model: null, effort: null, context: null, rows: 1 },
      })
      expect(layout.instrumentCells).toBe(Math.max(head, tail))
    }
  })

  it('still goes silent on a terminal too narrow for anything', () => {
    expect(withItems(4).instruments).toEqual({
      model: null,
      effort: null,
      items: [],
      context: null,
      rows: 1,
    })
  })
})

describe('a context window no call has reported on', () => {
  const unread = { percent: null, tone: EContextTone.Unknown } as const

  it('shows an em dash rather than reading zero', () => {
    const forms = readouts(unread)
    expect(forms.length).toBeGreaterThan(0)
    for (const form of forms) expect(form.text).toBe(UNMEASURED_READING)
  })

  it('keeps the em dash after the model and the effort have left', () => {
    const laid = footerLayout({
      width: FOOTER_GUTTER * 2 + UNMEASURED_READING.length,
      model: MODEL,
      effort: EEffort.Medium,
      context: unread,
    })
    expect(laid.instruments.context?.text).toBe(UNMEASURED_READING)
    expect(laid.instruments.model).toBeNull()
    expect(laid.instrumentCells).toBe(1)
  })
})
