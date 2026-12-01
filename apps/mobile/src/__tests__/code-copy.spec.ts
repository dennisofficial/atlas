import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'

const MOBILE = join(import.meta.dir, '..')

interface IJsxElement {
  attributes: Set<string>
}

const jsxElementsOf = ({ path, tag }: { path: string; tag: string }): IJsxElement[] => {
  const source = readFileSync(join(MOBILE, path), 'utf8')
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const elements: IJsxElement[] = []
  const visit = (node: ts.Node) => {
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      node.tagName.getText() === tag
    ) {
      elements.push({
        attributes: new Set(
          node.attributes.properties
            .filter(ts.isJsxAttribute)
            .map((attribute) => attribute.name.getText()),
        ),
      })
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return elements
}

const missingAttribute = ({
  elements,
  attribute,
}: {
  elements: IJsxElement[]
  attribute: string
}) => elements.filter((element) => !element.attributes.has(attribute)).length

describe('code copy wiring', () => {
  it('copies a fenced block at every markdown call in a message row', () => {
    const markdowns = jsxElementsOf({ path: 'thread/components/message-row.tsx', tag: 'Markdown' })

    expect(markdowns.length).toBe(4)
    expect(missingAttribute({ elements: markdowns, attribute: 'onCopyCode' })).toBe(0)
  })

  it('copies a fenced block in a context file and in memory entry markdown', () => {
    expect(
      missingAttribute({
        elements: jsxElementsOf({
          path: 'details/sections/context-file-page.tsx',
          tag: 'Markdown',
        }),
        attribute: 'onCopyCode',
      }),
    ).toBe(0)
    expect(
      missingAttribute({
        elements: jsxElementsOf({
          path: 'details/sections/context-file-page.tsx',
          tag: 'CodeBlock',
        }),
        attribute: 'onCopy',
      }),
    ).toBe(0)
    expect(
      missingAttribute({
        elements: jsxElementsOf({ path: 'app/(app)/settings/memory-entry.tsx', tag: 'Markdown' }),
        attribute: 'onCopyCode',
      }),
    ).toBe(0)
  })

  it('copies the source behind a diagram', () => {
    expect(
      missingAttribute({
        elements: jsxElementsOf({ path: 'thread/diagrams/diagram-card.tsx', tag: 'CodeBlock' }),
        attribute: 'onCopy',
      }),
    ).toBe(0)
    expect(
      missingAttribute({
        elements: jsxElementsOf({ path: 'app/(app)/diagram.tsx', tag: 'CodeBlock' }),
        attribute: 'onCopy',
      }),
    ).toBe(0)
  })

  it('writes the raw string to the system clipboard', () => {
    const source = readFileSync(join(MOBILE, 'clipboard/copy-code.ts'), 'utf8')

    expect(source).toContain('Clipboard.setStringAsync(value)')
  })
})
