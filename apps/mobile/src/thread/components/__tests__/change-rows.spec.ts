import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'

import { ECallState } from '@dltech/atlas-client/transcript'
import { EDiffLine, toCallId, type DiffHunk, type DiffLine } from '@dltech/atlas-core'

import type { ToolCall } from '@dltech/atlas-client/transcript'
import {
  changeOf,
  changeRowsOf,
  DIFF_ROW_CAP,
  gutterWidthOf,
  pathOf,
  sideLinesOf,
} from '../change-rows'

const COMPONENTS = join(import.meta.dir, '..')

const sourceOf = (name: string): string => readFileSync(join(COMPONENTS, name), 'utf8')

const jsxOf = (name: string, tag: string): Map<string, string>[] => {
  const file = ts.createSourceFile(
    name,
    sourceOf(name),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  )
  const elements: Map<string, string>[] = []
  const visit = (node: ts.Node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      if (node.tagName.getText() === tag) {
        const attributes = new Map<string, string>()
        for (const attribute of node.attributes.properties) {
          if (ts.isJsxAttribute(attribute)) {
            attributes.set(attribute.name.getText(), attribute.initializer?.getText() ?? 'true')
          }
        }
        elements.push(attributes)
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return elements
}

const memoDependenciesOf = (name: string): string[] => {
  const dependencies: string[] = []
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && node.expression.getText() === 'useMemo') {
      const list = node.arguments[1]
      if (list !== undefined) dependencies.push(list.getText())
    }
    ts.forEachChild(node, visit)
  }
  const file = ts.createSourceFile(
    name,
    sourceOf(name),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  )
  visit(file)
  return dependencies
}

const addedLines = (count: number, from = 1): DiffLine[] =>
  Array.from({ length: count }, (_unused, index) =>
    line({ kind: EDiffLine.Added, newNumber: from + index, text: `l${from + index}` }),
  )

const line = (args: Partial<DiffLine> & { kind: EDiffLine }): DiffLine => ({
  oldNumber: null,
  newNumber: null,
  text: '',
  ...args,
})

const context = (oldNumber: number, text: string): DiffLine =>
  line({ kind: EDiffLine.Context, oldNumber, newNumber: oldNumber, text })

const hunk = (lines: readonly DiffLine[]): DiffHunk => ({
  heading: '',
  oldStart: 1,
  newStart: 1,
  lines,
})

const callOf = (args: {
  name: string
  input: unknown
  output?: unknown
  state?: ECallState
}): ToolCall => ({
  callId: toCallId('c1'),
  name: args.name,
  input: args.input,
  output: args.output,
  modelText: '',
  state: args.state ?? ECallState.Ok,
  note: null,
  at: null,
  settledAt: null,
  attachments: [],
})

describe('changeRowsOf', () => {
  it('numbers and signs every source line in one column', () => {
    const rows = changeRowsOf({
      hunks: [
        hunk([
          context(1, 'a'),
          line({ kind: EDiffLine.Removed, oldNumber: 7, text: 'seven' }),
          line({ kind: EDiffLine.Added, newNumber: 7, text: 'SEVEN' }),
          context(8, 'eight'),
        ]),
      ],
    })

    expect(rows.rows).toEqual([
      { kind: EDiffLine.Context, number: '1', sign: ' ', text: 'a' },
      { kind: EDiffLine.Removed, number: '7', sign: '−', text: 'seven' },
      { kind: EDiffLine.Added, number: '7', sign: '+', text: 'SEVEN' },
      { kind: EDiffLine.Context, number: '8', sign: ' ', text: 'eight' },
    ])
  })

  it('takes the number a row owns, so a removal and an addition never share a gutter', () => {
    const rows = changeRowsOf({
      hunks: [
        hunk([
          line({ kind: EDiffLine.Removed, oldNumber: 100, text: 'gone' }),
          line({ kind: EDiffLine.Added, newNumber: 99, text: 'back' }),
        ]),
      ],
    })

    expect(rows.rows.map((row) => row.number)).toEqual(['100', '99'])
  })

  it('draws an elision as a gap row with the ellipsis in the number column', () => {
    const gap = (elided: number, overflow?: boolean) =>
      line({ kind: EDiffLine.Elision, elided, ...(overflow === true ? { overflow } : {}) })

    expect(changeRowsOf({ hunks: [hunk([gap(1)])] }).rows).toEqual([
      { kind: EDiffLine.Elision, number: '⋯', sign: ' ', text: '1 unchanged line' },
    ])
    expect(changeRowsOf({ hunks: [hunk([gap(12)])] }).rows[0]?.text).toBe('12 unchanged lines')
    expect(changeRowsOf({ hunks: [hunk([gap(51, true)])] }).rows[0]?.text).toBe('51 more lines')
  })

  it('keeps every hunk of a multi-hunk edit in order', () => {
    const rows = changeRowsOf({
      hunks: [
        hunk([line({ kind: EDiffLine.Added, newNumber: 1, text: 'one' })]),
        hunk([line({ kind: EDiffLine.Removed, oldNumber: 40, text: 'forty' })]),
      ],
    })
    expect(rows.rows.map((row) => row.text)).toEqual(['one', 'forty'])
    expect(rows).toMatchObject({ total: 2, hidden: 0 })
  })

  it('caps a long edit, says how many lines it hid and keeps the total', () => {
    const rows = changeRowsOf({ hunks: [hunk(addedLines(DIFF_ROW_CAP + 50))], cap: DIFF_ROW_CAP })
    expect(rows.rows).toHaveLength(DIFF_ROW_CAP)
    expect(rows.rows.at(-1)?.text).toBe('51 more lines')
    expect(rows).toMatchObject({ total: DIFF_ROW_CAP + 50, hidden: 51 })
  })

  it('books every source line behind a cap of one as hidden', () => {
    const rows = changeRowsOf({ hunks: [hunk(addedLines(250))], cap: 1 })
    expect(rows.rows.map((row) => row.text)).toEqual(['250 more lines'])
    expect(rows).toMatchObject({ total: 250, hidden: 250 })
  })

  it('hides the dropped hunks when the cap ends exactly on a hunk boundary', () => {
    const rows = changeRowsOf({
      hunks: [hunk(addedLines(200)), hunk(addedLines(50, 500))],
      cap: 200,
    })
    expect(rows.rows).toHaveLength(200)
    expect(rows.rows.some((row) => row.kind === EDiffLine.Elision)).toBe(false)
    expect(rows).toMatchObject({ total: 250, hidden: 50 })
  })

  it('names every overflow line a multi-hunk cap hides', () => {
    const rows = changeRowsOf({
      hunks: [hunk(addedLines(50)), hunk(addedLines(300, 500))],
      cap: 200,
    })
    expect(rows.rows.at(-1)?.text).toBe('151 more lines')
    expect(rows).toMatchObject({ total: 350, hidden: 151 })
  })

  it('hides nothing from a short edit', () => {
    const rows = changeRowsOf({ hunks: [hunk([context(1, 'a')])], cap: DIFF_ROW_CAP })
    expect(rows).toMatchObject({ total: 1, hidden: 0 })
  })
})

describe('gutterWidthOf', () => {
  it('sizes the gutter to the widest line number in the diff', () => {
    const rowsAt = (...numbers: number[]) =>
      changeRowsOf({ hunks: [hunk(numbers.map((number) => context(number, 'x')))] }).rows

    expect(gutterWidthOf(rowsAt(1, 9))).toBeLessThan(gutterWidthOf(rowsAt(9, 10)))
    expect(gutterWidthOf(rowsAt(10, 99))).toBeLessThan(gutterWidthOf(rowsAt(99, 100)))
    expect(gutterWidthOf(rowsAt(999, 1000))).toBeGreaterThan(gutterWidthOf(rowsAt(999)))
    expect(gutterWidthOf(rowsAt(10_000))).toBeGreaterThan(gutterWidthOf(rowsAt(1000)))
  })
})

describe('sideLinesOf', () => {
  it('names each row in the vocabulary the two highlighted sides are split by', () => {
    const { rows } = changeRowsOf({
      hunks: [
        hunk([
          context(1, 'a'),
          line({ kind: EDiffLine.Removed, oldNumber: 2, text: 'b' }),
          line({ kind: EDiffLine.Added, newNumber: 2, text: 'B' }),
          line({ kind: EDiffLine.Elision, elided: 3 }),
        ]),
      ],
    })

    expect(sideLinesOf(rows)).toEqual([
      { kind: 'context', text: 'a' },
      { kind: 'remove', text: 'b' },
      { kind: 'add', text: 'B' },
      { kind: 'gap', text: '3 unchanged lines' },
    ])
  })
})

describe('pathOf', () => {
  it('reads the path the call targets, which names the file in the diff header', () => {
    const pathOfCall = (call: ToolCall) => pathOf({ call, cwd: '' })

    expect(pathOfCall(callOf({ name: 'edit', input: { path: 'src/a.ts' } }))).toBe('src/a.ts')
    expect(pathOfCall(callOf({ name: 'write', input: { file_path: 'b.ts' } }))).toBe('b.ts')
    expect(pathOfCall(callOf({ name: 'edit', input: {} }))).toBe('edit')
  })

  it('drops the project directory the call names, so the header reads like web', () => {
    expect(
      pathOf({
        call: callOf({ name: 'edit', input: { path: '/work/repo/a.ts' } }),
        cwd: '/work/repo',
      }),
    ).toBe('a.ts')
  })
})

describe('change body wiring', () => {
  it('scrolls sideways only, with no height cap of its own', () => {
    const scrolls = jsxOf('change-body.tsx', 'ScrollView')
    const source = sourceOf('change-body.tsx')

    expect(scrolls.length).toBeGreaterThan(0)
    for (const scroll of scrolls) {
      expect(scroll.get('horizontal')).toBe('true')
      expect(scroll.get('scrollsToTop')).toBe('{false}')
    }
    expect(source).not.toContain('maxHeight')
    expect(source).not.toContain('nestedScrollEnabled')
  })

  it('draws the code in the reading colour on every row, sign and gutter coloured apart', () => {
    const source = sourceOf('change-body.tsx')

    expect(source).toContain('color={gap ? theme.mutedForeground : theme.foreground}')
    expect(source).toContain('if (kind === EDiffLine.Removed) return theme.diffRemoveForeground')
  })

  it('derives the rows once per hunk set and toggle, not on every render', () => {
    expect(memoDependenciesOf('change-body.tsx')).toEqual(['[rows]', '[body.hunks, all]'])
  })
})

describe('changeOf', () => {
  const PATCH = ['--- a/a.ts', '+++ b/a.ts', '@@ -1 +1 @@', '-seven', '+SEVEN', ''].join('\n')

  it('reads the shared body of a settled edit', () => {
    expect(
      changeOf(callOf({ name: 'edit', input: { path: 'a.ts' }, output: { diff: PATCH } })),
    ).toMatchObject({ kind: 'diff', added: 1, removed: 1 })
  })

  it('keeps the dictated body of an edit that is still being written', () => {
    expect(
      changeOf(
        callOf({
          name: 'edit',
          input: { path: 'a.ts', newString: 'x' },
          state: ECallState.Pending,
        }),
      ),
    ).toMatchObject({ kind: 'content', text: 'x' })
  })

  it('has no body for a failed edit, whose raw output stays on the row', () => {
    expect(
      changeOf(
        callOf({
          name: 'edit',
          input: { path: 'a.ts', newString: 'x' },
          output: { diff: PATCH },
          state: ECallState.Failed,
        }),
      ),
    ).toBeUndefined()
  })

  it('has no body for a tool that is not an edit', () => {
    expect(changeOf(callOf({ name: 'bash', input: { content: 'x' } }))).toBeUndefined()
  })
})
