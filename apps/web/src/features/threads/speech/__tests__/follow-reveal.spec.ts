import { describe, expect, it } from 'bun:test'

import { shouldRevealSentence } from '../follow-reveal'

const MARGIN = 24
const VIEWPORT = { top: 100, bottom: 600 }

describe('shouldRevealSentence', () => {
  it('leaves a sentence that sits fully inside the viewport', () => {
    expect(
      shouldRevealSentence({
        target: { top: 300, bottom: 320 },
        viewport: VIEWPORT,
        margin: MARGIN,
      }),
    ).toBe(false)
  })

  it('reveals a sentence above the viewport', () => {
    expect(
      shouldRevealSentence({
        target: { top: 20, bottom: 40 },
        viewport: VIEWPORT,
        margin: MARGIN,
      }),
    ).toBe(true)
  })

  it('reveals a sentence below the viewport', () => {
    expect(
      shouldRevealSentence({
        target: { top: 700, bottom: 720 },
        viewport: VIEWPORT,
        margin: MARGIN,
      }),
    ).toBe(true)
  })

  it('reveals a sentence clipped at the top edge', () => {
    expect(
      shouldRevealSentence({
        target: { top: 90, bottom: 140 },
        viewport: VIEWPORT,
        margin: MARGIN,
      }),
    ).toBe(true)
  })

  it('reveals a sentence clipped at the bottom edge', () => {
    expect(
      shouldRevealSentence({
        target: { top: 560, bottom: 610 },
        viewport: VIEWPORT,
        margin: MARGIN,
      }),
    ).toBe(true)
  })

  it('respects the margin at both edges', () => {
    expect(
      shouldRevealSentence({
        target: { top: 118, bottom: 130 },
        viewport: VIEWPORT,
        margin: MARGIN,
      }),
    ).toBe(true)
    expect(
      shouldRevealSentence({
        target: { top: 130, bottom: 140 },
        viewport: VIEWPORT,
        margin: MARGIN,
      }),
    ).toBe(false)
    expect(
      shouldRevealSentence({
        target: { top: 550, bottom: 570 },
        viewport: VIEWPORT,
        margin: MARGIN,
      }),
    ).toBe(false)
    expect(
      shouldRevealSentence({
        target: { top: 550, bottom: 590 },
        viewport: VIEWPORT,
        margin: MARGIN,
      }),
    ).toBe(true)
  })

  it('reveals the whole viewport when the margin swallows it', () => {
    expect(
      shouldRevealSentence({
        target: { top: 100, bottom: 110 },
        viewport: { top: 100, bottom: 110 },
        margin: MARGIN,
      }),
    ).toBe(true)
  })
})
