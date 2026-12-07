import { parseColor } from '@opentui/core'
import { testRender } from '@opentui/react/test-utils'
import { describe, expect, it } from 'bun:test'
import React from 'react'

import { EContextTone, EEffort, EMeterBand } from '@dltech/atlas-core'

import { Footer } from '../components/footer'
import { FOOTER_GUTTER } from '../footer-layout'
import { cellsOf } from '../hint-layout'
import { teardown } from '../markdown/__tests__/harness'
import { theme } from '../theme'
import { frameOf, HEIGHT } from './transcript-fixture'

const MODEL = 'haiku-4-5'

const WIDTHS = [24, 40, 60, 80, 120, 200] as const

const METERS = [
  { label: '5h', band: EMeterBand.Normal, text: '34%' },
  { label: 'wk', band: EMeterBand.Spent, text: '2h14m' },
] as const

const footer = (props: {
  width: number
  percent?: number
  tokensUsed?: number
  tone?: EContextTone
  meters?: readonly { label: string; band: EMeterBand; text: string }[]
}): React.ReactNode => (
  <Footer
    width={props.width}
    model={MODEL}
    effort={EEffort.Medium}
    {...(props.percent === undefined
      ? {}
      : {
          context: {
            percent: props.percent,
            tone: props.tone ?? EContextTone.Neutral,
            ...(props.tokensUsed === undefined ? {} : { tokensUsed: props.tokensUsed }),
            ...(props.meters === undefined ? {} : { meters: props.meters }),
          },
        })}
  />
)

const rgbOf = (colour: { r: number; g: number; b: number }): string =>
  [colour.r, colour.g, colour.b].map((channel) => Math.round(channel * 255)).join(',')

const readingInkOf = async (args: { tone: EContextTone; reading: string }): Promise<string> => {
  const setup = await testRender(
    <box flexDirection="column" width={140} height={HEIGHT}>
      {footer({ width: 140, percent: 40, tokensUsed: 400_000, tone: args.tone })}
    </box>,
    { width: 140, height: HEIGHT },
  )
  try {
    await setup.renderOnce()
    const span = setup
      .captureSpans()
      .lines.flatMap((line) => line.spans)
      .find((one) => one.text.includes(args.reading))
    return span === undefined ? 'missing' : rgbOf(span.fg)
  } finally {
    await teardown(setup)
  }
}

const rowsOf = (frame: string): string[] =>
  frame
    .split('\n')
    .map((row) => row.trimEnd())
    .filter((row) => row.trim().length > 0)

describe('the footer', () => {
  it('never lets a row run past the terminal', async () => {
    for (const width of WIDTHS) {
      const frame = await frameOf(footer({ width, percent: 62, tokensUsed: 124_000 }), width)
      for (const row of frame.split('\n')) expect(cellsOf(row.trimEnd())).toBeLessThanOrEqual(width)
    }
  })

  it('keeps what is answering on the left and what it is spending on the right', async () => {
    const frame = await frameOf(footer({ width: 140, percent: 62, tokensUsed: 124_000 }), 140)
    const rows = rowsOf(frame)
    expect(rows).toHaveLength(1)
    const row = rows[0] ?? ''
    expect(row.trimStart()).toStartWith(`${MODEL} med`)
    expect(row).toEndWith('124.0k 62%')
    expect(row).toContain('   ')
  })

  it('pushes the read-out to the far edge rather than trailing the model', async () => {
    const width = 140
    const frame = await frameOf(footer({ width, percent: 62, tokensUsed: 124_000 }), width)
    const row = rowsOf(frame)[0] ?? ''
    expect(cellsOf(row)).toBe(width - FOOTER_GUTTER)
  })

  it('reports the account windows alongside the context one', async () => {
    const frame = await frameOf(
      footer({ width: 160, percent: 62, tokensUsed: 124_000, meters: METERS }),
      160,
    )
    const row = rowsOf(frame)[0] ?? ''
    expect(row).toContain('124.0k')
    expect(row).toContain('5h 34%')
    expect(row).toEndWith('wk 2h14m')
  })

  it('names no keyboard shortcut — `?` on an empty draft does that', async () => {
    const frame = await frameOf(footer({ width: 140, percent: 62 }), 140)
    expect(frame).not.toContain('send')
    expect(frame).not.toContain('ctrl+')
  })

  it('draws no gauge — the figures carry the reading now', async () => {
    const frame = await frameOf(footer({ width: 120, percent: 62, tokensUsed: 124_000 }), 120)
    expect(frame).not.toContain('█')
    expect(frame).toContain('124.0k 62%')
  })

  it('spells out the consequence once the window is under pressure', async () => {
    const frame = await frameOf(
      footer({ width: 100, percent: 86, tone: EContextTone.Warning }),
      100,
    )
    expect(frame).toContain('context 86% — /rotate to rotate')
  })

  it('inks the reading by the tone the model decided', async () => {
    expect(await readingInkOf({ tone: EContextTone.Neutral, reading: '400.0k 40%' })).toBe(
      rgbOf(parseColor(theme.meta)),
    )
    expect(await readingInkOf({ tone: EContextTone.Warning, reading: 'context 400.0k 40%' })).toBe(
      rgbOf(parseColor(theme.warn)),
    )
    expect(await readingInkOf({ tone: EContextTone.Danger, reading: 'context 400.0k 40%' })).toBe(
      rgbOf(parseColor(theme.error)),
    )
  })

  it('keeps to one row with no meter at all when there is nothing to report', async () => {
    const frame = await frameOf(<Footer width={100} model={MODEL} />, 100)
    const rows = rowsOf(frame)
    expect(rows).toHaveLength(1)
    expect(frame).not.toContain('█')
    expect(frame).not.toContain('%')
  })
})
