import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { DiffViewer, gutterDigits, gutterNumbers, type DiffLine } from '../diff-viewer'

const lines: DiffLine[] = [
  { kind: 'context', text: 'keep', oldNumber: 1, newNumber: 1 },
  { kind: 'remove', text: 'old', oldNumber: 2 },
  { kind: 'add', text: 'new', newNumber: 2 },
  { kind: 'gap', text: '12 unchanged lines' },
]

describe('DiffViewer', () => {
  it('renders add, remove and gap rows with their markers', () => {
    const html = renderToStaticMarkup(
      <DiffViewer path="src/a.ts" lines={lines} added={1} removed={1} />,
    )

    expect(html).toContain('data-kind="add"')
    expect(html).toContain('data-kind="remove"')
    expect(html).toContain('data-kind="gap"')
    expect(html).toContain('bg-diff-add')
    expect(html).toContain('bg-diff-remove')
    expect(html).toContain('bg-diff-band')
    expect(html).toContain('12 unchanged lines')
    expect(html).toContain('+1')
    expect(html).toContain('−1')
  })

  it('shows the path and hunk header', () => {
    const html = renderToStaticMarkup(
      <DiffViewer path="src/a.ts" lines={lines} hunk="@@ -1,2 +1,2 @@" />,
    )

    expect(html).toContain('src/a.ts')
    expect(html).toContain('@@ -1,2 +1,2 @@')
  })

  it('keeps the card frame, path and counts by default', () => {
    const html = renderToStaticMarkup(
      <DiffViewer path="src/a.ts" lines={lines} added={1} removed={1} />,
    )

    expect(html).toContain('data-diff-viewer="card"')
    expect(html).toContain('rounded-lg')
    expect(html).toContain('src/a.ts')
  })

  it('drops the card chrome and header when embedded', () => {
    const html = renderToStaticMarkup(
      <DiffViewer
        path="src/a.ts"
        lines={lines}
        added={1}
        removed={1}
        hunk="@@ -2,3 +4,5 @@"
        embedded
      />,
    )

    expect(html).toContain('data-diff-viewer="embedded"')
    expect(html).not.toContain('rounded-lg')
    expect(html).not.toContain('bg-card')
    expect(html).not.toContain('src/a.ts')
    expect(html).not.toContain('+1')
    expect(html).not.toContain('−1')
    expect(html).toContain('@@ -2,3 +4,5 @@')
    expect(html).toContain('data-kind="add"')
    expect(html).toContain('data-kind="remove"')
    expect(html).toContain('data-kind="gap"')
  })

  it('omits counts when not given', () => {
    const html = renderToStaticMarkup(<DiffViewer path="a" lines={lines} />)

    expect(html).not.toContain('+1')
  })

  it('omits a zero term from the header totals', () => {
    const removedOnly = renderToStaticMarkup(
      <DiffViewer path="a" lines={lines} added={0} removed={3} />,
    )

    expect(removedOnly).toContain('−3')
    expect(removedOnly).not.toContain('+0')

    const addedOnly = renderToStaticMarkup(
      <DiffViewer path="a" lines={lines} added={3} removed={0} />,
    )

    expect(addedOnly).toContain('+3')
    expect(addedOnly).not.toContain('−0')
  })

  it('numbers inline rows with one gutter and split rows with two', () => {
    const [context, remove, add, gap] = lines as [DiffLine, DiffLine, DiffLine, DiffLine]

    expect(gutterNumbers({ line: add, mode: 'inline' })).toEqual(['2'])
    expect(gutterNumbers({ line: remove, mode: 'inline' })).toEqual(['2'])
    expect(gutterNumbers({ line: context, mode: 'split' })).toEqual(['1', '1'])
    expect(gutterNumbers({ line: remove, mode: 'split' })).toEqual(['2', ''])
    expect(gutterNumbers({ line: add, mode: 'split' })).toEqual(['', '2'])
    expect(gutterNumbers({ line: gap, mode: 'split' })).toEqual(['⋯'])
  })

  it('sizes the gutter to the widest line number in the diff', () => {
    expect(gutterDigits(lines)).toBe(1)
    expect(gutterDigits([{ kind: 'add', text: 'x', newNumber: 120 }])).toBe(3)
    expect(
      gutterDigits([
        { kind: 'remove', text: 'old', oldNumber: 10_012 },
        { kind: 'add', text: 'new', newNumber: 1003 },
      ]),
    ).toBe(5)
  })

  it('gives every gutter the same width so a long number never wraps', () => {
    const html = renderToStaticMarkup(
      <DiffViewer path="a" lines={[{ kind: 'add', text: 'x', newNumber: 1013 }]} />,
    )

    expect(html).toContain('width:calc(4ch + 1rem)')
    expect(html).toContain('whitespace-nowrap')
  })

  it('uses no removed surface utilities', () => {
    const html = renderToStaticMarkup(<DiffViewer path="a" lines={lines} />)

    expect(html).not.toContain('surface-panel')
    expect(html).not.toContain('text-meta')
  })
})
