import { describe, expect, it } from 'bun:test'

import { ECaptureKind } from '@dltech/atlas-core'

import { markdownSourcesOf } from '../markdown-sources'

const BASE = '/work/tree'

const sourcesOf = (text: string) => markdownSourcesOf({ text, baseDirectory: BASE })

describe('markdownSourcesOf', () => {
  it('ignores indented code and fenced code, including a reference definition inside a fence', () => {
    const sources = sourcesOf(
      [
        '    ![indented](indented.png)',
        '',
        '```md',
        '![fenced](fenced.png)',
        '[outside]: fenced.md',
        '```',
        '',
        '`![inline](inline.png)`',
        '',
        '[outside]',
      ].join('\n'),
    )

    expect(sources).toEqual([])
  })

  it('captures a link whose label is a nested image', () => {
    const sources = sourcesOf('[![badge](badge.png)](reports/report.md)')

    expect(sources.map((source) => [source.kind, source.destination])).toEqual([
      [ECaptureKind.File, 'reports/report.md'],
      [ECaptureKind.Image, 'badge.png'],
    ])
  })

  it('matches reference and inline forms to the same source identity', () => {
    const sources = sourcesOf(
      [
        '![shot](./shots/a.png)',
        '',
        '![shot][shot]',
        '',
        '[shot]: ./shots/a.png',
        '',
        '[report](file:///work/report.md)',
        '',
        '[report][r]',
        '',
        '[r]: <file:///work/report.md>',
      ].join('\n'),
    )

    expect(sources.map((source) => [source.kind, source.destination, source.path])).toEqual([
      [ECaptureKind.Image, './shots/a.png', '/work/tree/shots/a.png'],
      [ECaptureKind.File, 'file:///work/report.md', '/work/report.md'],
    ])
  })

  it('keeps fragments, encoded spaces and variables, and accepts remote images only', () => {
    const sources = sourcesOf(
      [
        '![shot](</work/assets/a b.png#page-2>)',
        '',
        '![remote](https://example.com/a.png)',
        '',
        '[site](https://example.com/report.md)',
        '',
        '[report](${ATLAS_THREAD_DIR}/report.md)',
      ].join('\n'),
    )

    expect(
      sources.map((source) => [source.destination, source.path ?? source.url, source.fragment]),
    ).toEqual([
      ['/work/assets/a b.png#page-2', '/work/assets/a b.png', 'page-2'],
      ['https://example.com/a.png', 'https://example.com/a.png', undefined],
      ['${ATLAS_THREAD_DIR}/report.md', '${ATLAS_THREAD_DIR}/report.md', undefined],
    ])
  })

  it('reads destinations from lists, headings, tables and quotes', () => {
    const sources = sourcesOf(
      [
        '# [plan](plan.md)',
        '',
        '> ![quote](quote.png)',
        '',
        '- [a](a.md)',
        '- ![b](b.png)',
        '',
        '| x |',
        '| - |',
        '| [c](c.md) |',
      ].join('\n'),
    )

    expect(sources.map((source) => source.destination)).toEqual([
      'plan.md',
      'quote.png',
      'a.md',
      'b.png',
      'c.md',
    ])
  })

  it('reads named and numeric character entities as the renderer does', () => {
    const sources = sourcesOf(
      [
        '![named](assets/a&amp;b.png)',
        '![decimal](assets/a&#38;b.png)',
        '![hex](assets/a&#x26;b.png)',
        '![literal](assets/a&b.png)',
        '![reference][shot]',
        '',
        '[shot]: assets/a&amp;b.png',
        '[report](../../tmp/a&amp;b.md#p&amp;2)',
      ].join('\n'),
    )

    expect(sources.map((source) => [source.kind, source.destination, source.path])).toEqual([
      [ECaptureKind.Image, 'assets/a&b.png', '/work/tree/assets/a&b.png'],
      [ECaptureKind.File, '../../tmp/a&b.md#p&2', '/tmp/a&b.md'],
    ])
    expect(sources.map((source) => source.fragment)).toEqual([undefined, 'p&2'])
  })

  it('keeps a backslash-escaped entity literal, as the renderer does', () => {
    const sources = sourcesOf(
      [
        '![escaped](assets/a\\&amp;b.png)',
        '![named](assets/a&amp;b.png)',
        '![file](file:///work/a&amp;b.png)',
      ].join('\n'),
    )

    expect(sources.map((source) => [source.destination, source.path])).toEqual([
      ['assets/a&amp;b.png', '/work/tree/assets/a&amp;b.png'],
      ['assets/a&b.png', '/work/tree/assets/a&b.png'],
      ['file:///work/a&b.png', '/work/a&b.png'],
    ])
  })

  it('keeps escaped punctuation and encoded spaces as the renderer reads them', () => {
    const sources = sourcesOf(
      [
        '![escaped](assets/a\\)b.png)',
        '![space](assets/a%20b.png)',
        '![angle](</assets/a b&amp;c.png>)',
      ].join('\n'),
    )

    expect(sources.map((source) => [source.destination, source.path])).toEqual([
      ['assets/a)b.png', '/work/tree/assets/a)b.png'],
      ['assets/a%20b.png', '/work/tree/assets/a b.png'],
      ['/assets/a b&c.png', '/assets/a b&c.png'],
    ])
  })
})
