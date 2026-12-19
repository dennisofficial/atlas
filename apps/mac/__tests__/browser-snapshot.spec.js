import { describe, expect, test } from 'bun:test'

import { changeOf, formatSnapshot, comparableOf, visibleItemsOf } from '../browser-snapshot.js'

const data = (items, extra = {}) => ({
  items,
  title: 'MCP servers',
  url: 'https://example.org/mcp',
  scrollY: 0,
  scrollMax: 0,
  ...extra,
})

const landing = [
  { depth: 0, kind: 'heading', line: 'heading "MCP servers" [h1]' },
  { depth: 0, kind: 'landmark', line: 'main @e1' },
  { depth: 1, kind: 'text', line: 'text: Atlas loads MCP servers from …' },
  { depth: 1, kind: 'control', line: 'button "Add" @e2' },
  { depth: 0, kind: 'landmark', line: 'form @e3' },
]

describe('formatting a snapshot', () => {
  test('writes the header and indents by depth', () => {
    expect(formatSnapshot({ data: data(landing) })).toBe(
      [
        'Page: MCP servers',
        'URL: https://example.org/mcp',
        '- heading "MCP servers" [h1]',
        '- main @e1',
        '  - button "Add" @e2',
      ].join('\n'),
    )
  })

  test('adds the scroll position only when the page scrolls', () => {
    expect(formatSnapshot({ data: data(landing, { scrollMax: 900, scrollY: 120 }) })).toContain(
      'Scrolled 120 of 900',
    )
    expect(formatSnapshot({ data: data(landing) })).not.toContain('Scrolled')
  })

  test('keeps page text for the full view and drops empty landmarks from both', () => {
    const full = formatSnapshot({ data: data(landing), full: true })
    expect(full).toContain('text: Atlas loads MCP servers')
    expect(full).toContain('- form @e3')
    const brief = formatSnapshot({ data: data(landing) })
    expect(brief).not.toContain('MCP servers from')
    expect(brief).not.toContain('form @e3')
  })

  test('counts the lines a cap dropped', () => {
    const many = Array.from({ length: 40 }, (_, index) => ({
      depth: 0,
      kind: 'control',
      line: `button "Button number ${index} with a long label" @e${index + 1}`,
    }))
    const text = formatSnapshot({ data: data(many), cap: 200 })
    const dropped = /\((\d+) more lines\. Snapshot a landmark ref/.exec(text)
    expect(dropped).not.toBeNull()
    expect(Number(dropped?.[1])).toBeGreaterThan(0)
    expect(text.length).toBeLessThan(400)
  })

  test('leaves the header off when asked', () => {
    expect(formatSnapshot({ data: data(landing), header: false }).startsWith('- heading')).toBe(
      true,
    )
  })

  test('keeps header and note inside the cap and trims a long title and url', () => {
    const long = data(landing, {
      title: 't'.repeat(10_000),
      url: `https://example.org/${'u'.repeat(10_000)}`,
    })
    const text = formatSnapshot({ data: long })
    expect(text.length).toBeLessThanOrEqual(6000)
    expect(text.split('\n')[0]).toBe(`Page: ${'t'.repeat(150)}`)
    expect(text.split('\n')[1]).toBe(`URL: https://example.org/${'u'.repeat(280)}`)
  })

  test('compares controls and page text in a diff', () => {
    const comparable = comparableOf(data(landing))
    expect(comparable.lines).toEqual([
      'heading "MCP servers" [h1]',
      'main @e1',
      'text: Atlas loads MCP servers from …',
      'button "Add" @e2',
      'form @e3',
    ])
    expect(comparable.url).toBe('https://example.org/mcp')
    expect(visibleItemsOf({ items: landing, full: false })).toHaveLength(3)
  })
})

describe('what changed between two snapshots', () => {
  const before = [
    'heading "Sign in" [h1]',
    'link "Docs" @e2',
    'link "Pricing" @e3',
    'textbox "Email" @e4',
    'button "Sign in" @e1',
  ]

  test('names the lines that arrived and the lines that left', () => {
    const after = before.slice(0, -1).concat('button "Continue" @e3')
    expect(changeOf({ before, after })).toEqual({
      kind: 'changed',
      text: ['New on the page:', '- button "Continue" @e3', '1 line left the page.'].join('\n'),
    })
  })

  test('says nothing changed when the lines match', () => {
    expect(changeOf({ before, after: before })).toEqual({
      kind: 'same',
      text: 'Nothing on the page changed.',
    })
  })

  test('falls back to a snapshot when most of the page changed', () => {
    expect(changeOf({ before, after: ['heading "New" [h1]', 'button "Go" @e9'] }).kind).toBe(
      'fallback',
    )
    expect(changeOf({ before: ['a', 'b'], after: ['c', 'd'] }).kind).toBe('fallback')
  })

  test('falls back when the added lines are too long for the report', () => {
    const long = `button "${'x'.repeat(2100)}" @e4`
    expect(changeOf({ before: [], after: [long] }).kind).toBe('fallback')
  })

  test('counts a repeated line only as often as it was there', () => {
    const change = changeOf({
      before: ['link "Docs" @e2'],
      after: ['link "Docs" @e2', 'link "Docs" @e2'],
    })
    expect(change).toEqual({
      kind: 'changed',
      text: ['New on the page:', '- link "Docs" @e2'].join('\n'),
    })
  })
})
