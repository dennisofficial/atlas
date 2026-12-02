import { describe, expect, test } from 'bun:test'

import { EX_PER_EM, mathSizeOf, mathSvgOf, mathXmlOf } from '../math-svg'

describe('mathSvgOf', () => {
  test('turns LaTeX into an SVG body with its ex size', () => {
    const math = mathSvgOf({ source: 'E = mc^2', display: false })
    expect(math).not.toBeNull()
    expect(math?.viewBox.startsWith('0 ')).toBe(true)
    expect(math?.widthEx).toBeGreaterThan(0)
    expect(math?.heightEx).toBeGreaterThan(0)
    expect(math?.inner.includes('<path')).toBe(true)
  })

  test('keeps no id references so each drawing stands alone', () => {
    const math = mathSvgOf({ source: '\\sum_{i=1}^{n} i', display: true })
    expect(math?.inner.includes('<use')).toBe(false)
    expect(math?.inner.includes('<defs')).toBe(false)
  })

  test('caches by source and display', () => {
    const first = mathSvgOf({ source: 'a+b', display: true })
    const second = mathSvgOf({ source: 'a+b', display: true })
    const inline = mathSvgOf({ source: 'a+b', display: false })
    expect(second).toBe(first)
    expect(inline).not.toBe(first)
  })

  test('measures a whole inline formula rather than its first token', () => {
    const formula = mathSvgOf({ source: 'E = mc^2', display: false })
    const glyph = mathSvgOf({ source: 'E', display: false })
    expect(formula?.widthEx ?? 0).toBeGreaterThan((glyph?.widthEx ?? 0) * 3)
  })

  test('reports broken LaTeX instead of drawing an error box', () => {
    expect(mathSvgOf({ source: '\\frac{1}{', display: false })).toBeNull()
    expect(mathSvgOf({ source: '\\nope{x}', display: false })).toBeNull()
  })

  test('a display formula is taller than the same formula inline', () => {
    const display = mathSvgOf({ source: '\\frac{a}{b}', display: true })
    const inline = mathSvgOf({ source: '\\frac{a}{b}', display: false })
    expect(display?.heightEx).toBeGreaterThan(inline?.heightEx ?? 0)
  })
})

describe('mathSizeOf', () => {
  test('converts ex to points at the font size', () => {
    expect(mathSizeOf({ widthEx: 1.733, heightEx: 2.262, fontSize: 17 })).toEqual({
      width: Math.ceil(1.733 * 17 * EX_PER_EM),
      height: 17,
    })
  })

  test('rounds up so a drawing never clips', () => {
    expect(mathSizeOf({ widthEx: 1, heightEx: 1, fontSize: 10 })).toEqual({ width: 5, height: 5 })
  })
})

describe('mathXmlOf', () => {
  test('tints the drawing with the theme colour', () => {
    const math = mathSvgOf({ source: 'x', display: false })
    if (math === null) throw new Error('expected a drawing')
    const xml = mathXmlOf({ math, color: '#eaeaea' })
    expect(xml.includes('currentColor')).toBe(false)
    expect(xml.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true)
    expect(xml.includes('fill="#eaeaea"')).toBe(true)
  })
})
