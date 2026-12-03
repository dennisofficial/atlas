import { describe, expect, test } from 'bun:test'

import { EMdBlock, EMdSpan, type MdSpan, parseMarkdown } from '../markdown/parse'

const text = (value: string) => ({ type: EMdSpan.Text, value }) as const

const math = (value: string) => ({ type: EMdSpan.Math, value }) as const

const spansOf = (source: string) => {
  const [block] = parseMarkdown(source)
  return block?.type === EMdBlock.Paragraph ? block.spans : []
}

const hasMath = (spans: MdSpan[]): boolean =>
  spans.some((span) => {
    if (span.type === EMdSpan.Math) return true
    if (span.type === EMdSpan.Text || span.type === EMdSpan.Code || span.type === EMdSpan.Image)
      return false
    return hasMath(span.children)
  })

describe('inline math', () => {
  test('double dollars inside a sentence become a math span', () => {
    expect(spansOf('Inline: $$E = mc^2$$.')).toEqual([
      text('Inline: '),
      math('E = mc^2'),
      text('.'),
    ])
  })

  test('money stays text', () => {
    expect(spansOf('for $21.94 and $54.80')).toEqual([text('for $21.94 and $54.80')])
  })

  test('a single dollar pair is never math', () => {
    expect(spansOf('$x$')).toEqual([text('$x$')])
  })

  test('an escaped dollar is text and does not open math', () => {
    expect(spansOf('costs \\$5.99 each')).toEqual([text('costs $5.99 each')])
  })

  test('math after an escaped dollar still parses', () => {
    expect(spansOf('\\$5 then $$x$$')).toEqual([text('$5 then '), math('x')])
  })

  test('an unclosed double dollar stays literal', () => {
    expect(spansOf('see $$x here')).toEqual([text('see $$x here')])
  })

  test('empty double dollars are not math', () => {
    expect(spansOf('a $$$$ b')).toEqual([text('a $$$$ b')])
  })

  test('math survives inside emphasis', () => {
    expect(spansOf('**$$x$$**')).toEqual([{ type: EMdSpan.Strong, children: [math('x')] }])
  })

  test('emphasis does not close on a marker inside a formula', () => {
    expect(spansOf('*a $$x*y$$*')).toEqual([
      { type: EMdSpan.Em, children: [text('a '), math('x*y')] },
    ])
  })
})

describe('block math', () => {
  test('a formula between its own lines is one math block', () => {
    expect(parseMarkdown('$$\n\\sum_{i=1}^{n} i\n$$')).toEqual([
      { type: EMdBlock.Math, value: '\\sum_{i=1}^{n} i' },
    ])
  })

  test('a formula alone on one line is inline math inside a paragraph', () => {
    expect(parseMarkdown('$$E = mc^2$$')).toEqual([
      { type: EMdBlock.Paragraph, spans: [math('E = mc^2')] },
    ])
  })

  test('two formulas on one line stay two inline formulas', () => {
    expect(parseMarkdown('$$x$$ and $$y$$')).toEqual([
      { type: EMdBlock.Paragraph, spans: [math('x'), text(' and '), math('y')] },
    ])
  })

  test('an opening fence may carry metadata after its dollars', () => {
    expect(parseMarkdown('$$asciimath\nx < y\n$$')).toEqual([
      { type: EMdBlock.Math, value: 'x < y' },
    ])
  })

  test('a closing fence with text after its dollars does not close the block', () => {
    expect(parseMarkdown('$$\nx\n$$ y\n$$')).toEqual([{ type: EMdBlock.Math, value: 'x\n$$ y' }])
  })

  test('a line ending in dollars does not close the block', () => {
    expect(parseMarkdown('$$\nx\\$$\nz\n$$')).toEqual([{ type: EMdBlock.Math, value: 'x\\$$\nz' }])
  })

  test('a link definition inside a formula stays in the formula', () => {
    expect(parseMarkdown('$$\n[x]: value\nx\n$$')).toEqual([
      { type: EMdBlock.Math, value: '[x]: value\nx' },
    ])
  })

  test('an unclosed block stays paragraph text', () => {
    expect(parseMarkdown('$$\nunclosed')).toEqual([
      { type: EMdBlock.Paragraph, spans: [text('$$ unclosed')] },
    ])
  })

  test('a longer fence closes on a fence at least as long', () => {
    expect(parseMarkdown('$$$\nx\n$$$')).toEqual([{ type: EMdBlock.Math, value: 'x' }])
    expect(parseMarkdown('$$\nx\n$$$')).toEqual([{ type: EMdBlock.Math, value: 'x' }])
  })

  test('an empty block never becomes math', () => {
    const blocks = parseMarkdown('$$\n$$')
    expect(blocks.some((block) => block.type === EMdBlock.Math)).toBe(false)
  })

  test('dollars inside a fence stay code', () => {
    expect(parseMarkdown('```\n$$\nx\n$$\n```')).toEqual([
      { type: EMdBlock.Code, value: '$$\nx\n$$', closed: true },
    ])
  })

  test('a block splits the text around it', () => {
    expect(parseMarkdown('before\n$$\nx\n$$\nafter')).toEqual([
      { type: EMdBlock.Paragraph, spans: [text('before')] },
      { type: EMdBlock.Math, value: 'x' },
      { type: EMdBlock.Paragraph, spans: [text('after')] },
    ])
  })
})

describe('math in other blocks', () => {
  test('a heading carries a math span', () => {
    const [heading] = parseMarkdown('## $$x$$')
    expect(heading?.type === EMdBlock.Heading && heading.spans).toEqual([math('x')])
  })

  test('a list item carries a math span', () => {
    const [list] = parseMarkdown('- $$x$$')
    expect(list?.type === EMdBlock.List && list.items[0]?.spans).toEqual([math('x')])
  })

  test('a table cell carries a math span', () => {
    const [table] = parseMarkdown('| a |\n| --- |\n| $$x$$ |')
    expect(table?.type === EMdBlock.Table && table.rows[0]?.[0]).toEqual([math('x')])
  })

  test('a link label keeps its math span', () => {
    expect(spansOf('[$$x$$](https://example.com)')).toEqual([
      { type: EMdSpan.Link, href: 'https://example.com', children: [math('x')] },
    ])
  })
})

describe('money is not math', () => {
  test('prices and an unclosed pair raise no math span', () => {
    expect(hasMath(spansOf('It costs $21.94, about $$ 20'))).toBe(false)
  })
})
