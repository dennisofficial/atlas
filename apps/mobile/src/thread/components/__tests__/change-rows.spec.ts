import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'

import { ECallState } from '@dltech/atlas-client/transcript'
import { EDiffLine, toCallId, type DiffHunk, type DiffLine } from '@dltech/atlas-core'

import type { ToolCall } from '@dltech/atlas-client/transcript'
import { changeOf, changeRowsOf, DIFF_ROW_CAP } from '../change-rows'

const COMPONENTS = join(import.meta.dir, '..')

const attributesOf = (node: ts.JsxOpeningElement | ts.JsxSelfClosingElement) => {
  const attributes = new Map<string, string>()
  for (const attribute of node.attributes.properties) {
    if (ts.isJsxAttribute(attribute)) {
      attributes.set(attribute.name.getText(), attribute.initializer?.getText() ?? 'true')
    }
  }
  return attributes
}

const sourceOf = (name: string): string => readFileSync(join(COMPONENTS, name), 'utf8')

const sourceFileOf = (name: string): ts.SourceFile =>
  ts.createSourceFile(name, sourceOf(name), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)

const textSpansInRows = (name: string): Map<string, string>[] => {
  const spans: Map<string, string>[] = []
  const collect = (node: ts.Node) => {
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      node.tagName.getText() === 'Text'
    ) {
      spans.push(attributesOf(node))
    }
    ts.forEachChild(node, collect)
  }
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && node.expression.getText() === 'rows.map') {
      collect(node)
      return
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFileOf(name))
  return spans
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
  visit(sourceFileOf(name))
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

const textsOf = (args: Parameters<typeof changeRowsOf>[0]) =>
  changeRowsOf(args).rows.map((row) => row.text)

describe('changeRowsOf', () => {
  it('aligns line numbers and signs the source lines', () => {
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
    expect(rows.rows.map((row) => row.text)).toEqual([
      '1 1   a',
      '7   - seven',
      '  7 + SEVEN',
      '8 8   eight',
    ])
    expect(rows.rows.map((row) => row.kind)).toEqual([
      EDiffLine.Context,
      EDiffLine.Removed,
      EDiffLine.Added,
      EDiffLine.Context,
    ])
  })

  it('sizes the gutter from the largest line number in the edit', () => {
    expect(
      textsOf({
        hunks: [
          hunk([
            context(9, 'a'),
            line({ kind: EDiffLine.Removed, oldNumber: 100, text: 'gone' }),
            context(101, 'b'),
          ]),
        ],
      }),
    ).toEqual(['  9   9   a', '100     - gone', '101 101   b'])
  })

  it('names an elided run of unchanged lines in the singular and the plural', () => {
    const gap = (elided: number) => line({ kind: EDiffLine.Elision, elided })
    expect(textsOf({ hunks: [hunk([gap(1)])] })).toEqual(['… 1 unchanged line'])
    expect(textsOf({ hunks: [hunk([gap(12)])] })).toEqual(['… 12 unchanged lines'])
  })

  it('keeps every hunk of a multi-hunk edit in order', () => {
    const rows = changeRowsOf({
      hunks: [
        hunk([line({ kind: EDiffLine.Added, newNumber: 1, text: 'one' })]),
        hunk([line({ kind: EDiffLine.Removed, oldNumber: 40, text: 'forty' })]),
      ],
    })
    expect(rows.rows.map((row) => row.text)).toEqual(['    1 + one', '40    - forty'])
    expect(rows).toMatchObject({ total: 2, hidden: 0 })
  })

  it('caps a long edit, says how many lines it hid and keeps the total', () => {
    const rows = changeRowsOf({ hunks: [hunk(addedLines(DIFF_ROW_CAP + 50))], cap: DIFF_ROW_CAP })
    expect(rows.rows).toHaveLength(DIFF_ROW_CAP)
    expect(rows.rows.at(-1)?.text).toBe('… 51 more lines')
    expect(rows).toMatchObject({ total: DIFF_ROW_CAP + 50, hidden: 51 })
  })

  it('books every source line behind a cap of one as hidden', () => {
    const rows = changeRowsOf({ hunks: [hunk(addedLines(250))], cap: 1 })
    expect(rows.rows.map((row) => row.text)).toEqual(['… 250 more lines'])
    expect(rows).toMatchObject({ total: 250, hidden: 250 })
  })

  it('hides the dropped hunks when the cap ends exactly on a hunk boundary', () => {
    const rows = changeRowsOf({
      hunks: [hunk(addedLines(200)), hunk(addedLines(50, 500))],
      cap: 200,
    })
    expect(rows.rows).toHaveLength(200)
    expect(rows.rows.some((row) => row.text.startsWith('…'))).toBe(false)
    expect(rows).toMatchObject({ total: 250, hidden: 50 })
  })

  it('names every overflow line a multi-hunk cap hides', () => {
    const rows = changeRowsOf({
      hunks: [hunk(addedLines(50)), hunk(addedLines(300, 500))],
      cap: 200,
    })
    expect(rows.rows.at(-1)?.text).toBe('… 151 more lines')
    expect(rows).toMatchObject({ total: 350, hidden: 151 })
  })

  it('hides nothing from a short edit', () => {
    const rows = changeRowsOf({ hunks: [hunk([context(1, 'a')])], cap: DIFF_ROW_CAP })
    expect(rows).toMatchObject({ total: 1, hidden: 0 })
  })
})

describe('change body wiring', () => {
  it('states the type of every row span, because a nested Text inherits none', () => {
    const spans = textSpansInRows('change-body.tsx')

    expect(spans).toHaveLength(1)
    expect(spans[0]?.get('size')).toBe('{ETextRole.Xs}')
    expect(spans[0]?.get('family')).toBe('{EFontFamily.Mono}')
    expect(spans[0]?.get('leading')).toBe('{1.625}')
  })

  it('derives the rows once per hunk set and toggle, not on every render', () => {
    expect(memoDependenciesOf('change-body.tsx')).toEqual(['[hunks, all]'])
  })
})

describe('changeOf', () => {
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
