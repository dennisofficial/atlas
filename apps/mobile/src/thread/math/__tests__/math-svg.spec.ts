import { describe, expect, test } from 'bun:test'

import { EX_PER_EM, MATH_CACHE_LIMIT, mathSizeOf, mathSvgOf, mathXmlOf } from '../math-svg'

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

  test('drops the data attributes that react-native-svg forwards to the web DOM', () => {
    const math = mathSvgOf({ source: '\\frac{a}{b} + \\mathbb{R}', display: true })
    expect(math?.inner.includes('<path')).toBe(true)
    expect(math?.inner.includes('data-')).toBe(false)
  })

  test('draws a double-struck letter', () => {
    const math = mathSvgOf({ source: '\\mathbb{R}', display: false })
    expect(math?.inner.includes('<path')).toBe(true)
  })

  test('draws a fraktur letter', () => {
    const math = mathSvgOf({ source: '\\mathfrak{g}', display: false })
    expect(math?.inner.includes('<path')).toBe(true)
  })

  test('draws script, calligraphic and the ell variant', () => {
    for (const source of ['\\mathscr{F}', '\\mathcal{L}', '\\ell']) {
      expect(mathSvgOf({ source, display: false })?.inner.includes('<path')).toBe(true)
    }
  })

  test('falls back instead of throwing for a range left out to keep the bundle small', () => {
    expect(mathSvgOf({ source: '\\mathsf{x}', display: false })).toBeNull()
    expect(mathSvgOf({ source: '\\mathtt{x}', display: false })).toBeNull()
  })

  test('falls back instead of throwing when a font range is not preloaded', () => {
    expect(mathSvgOf({ source: '\\text{שלום}', display: false })).toBeNull()
  })
})

describe('macro isolation', () => {
  test('does not carry a definition into the next formula', () => {
    expect(mathSvgOf({ source: '\\newcommand{\\abc}{y}\\abc', display: false })).not.toBeNull()
    expect(mathSvgOf({ source: '\\abc', display: false })).toBeNull()
  })

  test('does not carry an environment into the next formula', () => {
    const defined = '\\newenvironment{foo}{x}{y}\\begin{foo}a\\end{foo}'
    expect(mathSvgOf({ source: defined, display: false })).not.toBeNull()
    expect(mathSvgOf({ source: '\\begin{foo}b\\end{foo}', display: false })).toBeNull()
  })

  test('does not carry a redefined delimiter into the next formula', () => {
    const plain = '\\left\\langle w\\right\\rangle'
    const fresh = mathSvgOf({ source: plain, display: true })
    mathSvgOf({ source: '\\let\\langle=\\rangle\\left\\langle v\\right\\rangle', display: true })
    expect(mathSvgOf({ source: `${plain}\\,`, display: true })?.inner).toContain(
      fresh?.inner.split('<path')[1]?.slice(0, 40) ?? 'missing',
    )
  })

  test('render order does not change a result', () => {
    expect(mathSvgOf({ source: '\\zzz', display: false })).toBeNull()
    expect(mathSvgOf({ source: '\\newcommand{\\zzz}{q}\\zzz', display: false })).not.toBeNull()
    expect(mathSvgOf({ source: '\\zzz', display: false })).toBeNull()
  })
})

describe('cache', () => {
  test('keeps a bounded number of drawings', () => {
    const first = mathSvgOf({ source: '\\alpha_1', display: false })
    for (let index = 0; index < MATH_CACHE_LIMIT; index++) {
      mathSvgOf({ source: `\\alpha_{${index + 2}}`, display: false })
    }
    expect(mathSvgOf({ source: '\\alpha_1', display: false })).not.toBe(first)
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
