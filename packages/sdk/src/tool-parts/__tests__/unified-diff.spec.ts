import { describe, expect, test } from 'bun:test'
import { renderUnifiedDiff } from '@dltech/atlas-tools/unified-diff'

import { EUnifiedDiffLine, parseUnifiedDiff } from '../index'

describe('parseUnifiedDiff', () => {
  test('reads one changed middle as context, removed and added lines with both numbers', () => {
    const diff = renderUnifiedDiff({
      path: 'a.ts',
      oldContent: 'a\nb\nc\n',
      newContent: 'a\nB\nc\n',
    })
    expect(parseUnifiedDiff(diff)).toEqual([
      {
        oldStart: 1,
        oldLines: 3,
        newStart: 1,
        newLines: 3,
        lines: [
          { kind: EUnifiedDiffLine.Context, text: 'a', oldLine: 1, newLine: 1 },
          { kind: EUnifiedDiffLine.Removed, text: 'b', oldLine: 2 },
          { kind: EUnifiedDiffLine.Added, text: 'B', newLine: 2 },
          { kind: EUnifiedDiffLine.Context, text: 'c', oldLine: 3, newLine: 3 },
        ],
      },
    ])
  })

  test('reads a created file as added lines below one line number', () => {
    const diff = renderUnifiedDiff({ path: 'new.ts', oldContent: null, newContent: 'one\ntwo\n' })
    const [hunk] = parseUnifiedDiff(diff)
    expect(hunk?.lines).toEqual([
      { kind: EUnifiedDiffLine.Added, text: 'one', newLine: 1 },
      { kind: EUnifiedDiffLine.Added, text: 'two', newLine: 2 },
    ])
  })

  test('reads several hunks of one file', () => {
    const lines = Array.from({ length: 40 }, (_, index) => `line ${index}`)
    const changed = [...lines]
    changed[1] = 'first change'
    changed[35] = 'last change'
    const hunks = parseUnifiedDiff(
      renderUnifiedDiff({
        path: 'long.ts',
        oldContent: `${lines.join('\n')}\n`,
        newContent: `${changed.join('\n')}\n`,
      }),
    )
    expect(hunks).toHaveLength(2)
    expect(hunks[0]?.lines.some((line) => line.text === 'first change')).toBe(true)
    expect(hunks[1]?.lines.some((line) => line.text === 'last change')).toBe(true)
  })

  test('skips the no-newline marker and keeps the lines around it', () => {
    const hunks = parseUnifiedDiff(
      [
        '--- a',
        '+++ a',
        '@@ -1,1 +1,1 @@',
        '-x',
        '\\ No newline at end of file',
        '+y',
        '\\ No newline at end of file',
        '',
      ].join('\n'),
    )
    expect(hunks[0]?.lines).toEqual([
      { kind: EUnifiedDiffLine.Removed, text: 'x', oldLine: 1 },
      { kind: EUnifiedDiffLine.Added, text: 'y', newLine: 1 },
    ])
  })

  test('has no hunks for a header with no change and for an empty diff', () => {
    expect(parseUnifiedDiff('--- a\n+++ a\n')).toEqual([])
    expect(parseUnifiedDiff('')).toEqual([])
  })
})
