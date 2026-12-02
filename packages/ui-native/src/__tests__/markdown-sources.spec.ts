import { describe, expect, test } from 'bun:test'

import { EMdBlock, EMdSpan, type MdSpan, parseMarkdown } from '../markdown/parse'

const spansOf = (
  source: string,
  options?: { isCaptured?: (destination: string) => boolean },
): MdSpan[] => {
  const [block] = parseMarkdown(source, options)
  return block?.type === EMdBlock.Paragraph ? block.spans : []
}

const captured = (destination: string): boolean => destination.startsWith('/tmp/')

describe('inline images', () => {
  test('an image keeps its destination and alt text', () => {
    expect(spansOf('see ![the chart](/tmp/chart.png) here')).toEqual([
      { type: EMdSpan.Text, value: 'see ' },
      { type: EMdSpan.Image, source: '/tmp/chart.png', alt: 'the chart' },
      { type: EMdSpan.Text, value: ' here' },
    ])
  })

  test('a reference-style image resolves through its definition', () => {
    expect(spansOf('![shot][s]\n\n[s]: /tmp/shot.png\n')).toEqual([
      { type: EMdSpan.Image, source: '/tmp/shot.png', alt: 'shot' },
    ])
  })

  test('a definition line renders no prose', () => {
    expect(spansOf('words\n\n[s]: /tmp/shot.png')).toEqual([{ type: EMdSpan.Text, value: 'words' }])
  })
})

describe('link destinations', () => {
  test('an ordinary web link is untouched', () => {
    expect(spansOf('[docs](https://example.com/a)')).toEqual([
      {
        type: EMdSpan.Link,
        href: 'https://example.com/a',
        children: [{ type: EMdSpan.Text, value: 'docs' }],
      },
    ])
  })

  test('a captured local destination becomes a captured link', () => {
    expect(spansOf('[report](/tmp/report.md)', { isCaptured: captured })).toEqual([
      {
        type: EMdSpan.Link,
        href: '/tmp/report.md',
        captured: true,
        children: [{ type: EMdSpan.Text, value: 'report' }],
      },
    ])
  })

  test('a captured file destination survives the inert file scheme', () => {
    expect(spansOf('[build](file:///tmp/build.log)', { isCaptured: () => true })).toEqual([
      {
        type: EMdSpan.Link,
        href: 'file:///tmp/build.log',
        captured: true,
        children: [{ type: EMdSpan.Text, value: 'build' }],
      },
    ])
    expect(spansOf('[build](file:///etc/passwd)')).toEqual([{ type: EMdSpan.Text, value: 'build' }])
  })

  test('an uncaptured relative destination links with its raw href', () => {
    expect(spansOf('[report](/tmp/report.md)')).toEqual([
      {
        type: EMdSpan.Link,
        href: '/tmp/report.md',
        children: [{ type: EMdSpan.Text, value: 'report' }],
      },
    ])
  })

  test('an unsafe scheme stays blocked even when a predicate is supplied', () => {
    expect(spansOf('[x](javascript:alert(1))', { isCaptured: () => false })).toEqual([
      { type: EMdSpan.Text, value: 'x' },
    ])
  })

  test('a reference-style link resolves through its definition', () => {
    expect(spansOf('[report][r]\n\n[r]: /tmp/report.md', { isCaptured: captured })).toEqual([
      {
        type: EMdSpan.Link,
        href: '/tmp/report.md',
        captured: true,
        children: [{ type: EMdSpan.Text, value: 'report' }],
      },
    ])
  })

  test('a collapsed and a shortcut reference resolve too', () => {
    expect(spansOf('[report][]\n\n[report]: /tmp/report.md', { isCaptured: captured })).toEqual([
      {
        type: EMdSpan.Link,
        href: '/tmp/report.md',
        captured: true,
        children: [{ type: EMdSpan.Text, value: 'report' }],
      },
    ])
    expect(spansOf('[report]\n\n[report]: /tmp/report.md', { isCaptured: captured })).toEqual([
      {
        type: EMdSpan.Link,
        href: '/tmp/report.md',
        captured: true,
        children: [{ type: EMdSpan.Text, value: 'report' }],
      },
    ])
  })

  test('an undefined shortcut stays text', () => {
    expect(spansOf('[report] alone')).toEqual([{ type: EMdSpan.Text, value: '[report] alone' }])
  })

  test('a definition inside a fenced block does not resolve', () => {
    const blocks = parseMarkdown('```\n[a]: /tmp/a.png\n```\n\n[a]')
    expect(blocks[0]).toEqual({
      type: EMdBlock.Code,
      value: '[a]: /tmp/a.png',
      closed: true,
    })
    expect(blocks[1]).toEqual({
      type: EMdBlock.Paragraph,
      spans: [{ type: EMdSpan.Text, value: '[a]' }],
    })
  })
})

describe('math sources', () => {
  test('an inline formula hands the renderer its source', () => {
    expect(spansOf('so $$a^2$$ here')).toEqual([
      { type: EMdSpan.Text, value: 'so ' },
      { type: EMdSpan.Math, value: 'a^2' },
      { type: EMdSpan.Text, value: ' here' },
    ])
  })

  test('a block formula hands the renderer its source and keeps its lines', () => {
    const [block] = parseMarkdown('$$\n\\frac{a}{b}\n+ c\n$$')
    expect(block).toEqual({ type: EMdBlock.Math, value: '\\frac{a}{b}\n+ c' })
  })

  test('brackets and parentheses inside a formula stay math', () => {
    expect(parseMarkdown('$$\\left[x\\right](y)$$')).toEqual([
      { type: EMdBlock.Paragraph, spans: [{ type: EMdSpan.Math, value: '\\left[x\\right](y)' }] },
    ])
  })
})
