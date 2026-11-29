import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'

const WINDOW_PROPS = ['windowSize', 'maxToRenderPerBatch', 'initialNumToRender']

const windowPropsOf = (source: string): string[] => {
  const file = ts.createSourceFile(
    'transcript.tsx',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  )
  const found: string[] = []
  const visit = (node: ts.Node) => {
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      node.tagName.getText() === 'FlatList'
    ) {
      for (const attribute of node.attributes.properties) {
        if (ts.isJsxAttribute(attribute) && WINDOW_PROPS.includes(attribute.name.getText())) {
          found.push(attribute.name.getText())
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return found
}

describe('transcript render window', () => {
  it('keeps the default window, because a narrower one re-lays out the list in an endless loop on iOS', () => {
    const source = readFileSync(join(import.meta.dir, '../transcript.tsx'), 'utf8')
    expect(windowPropsOf(source)).toEqual([])
  })

  it('finds a narrowed window', () => {
    const source = 'const A = () => <FlatList data={[]} windowSize={9} maxToRenderPerBatch={4} />'
    expect(windowPropsOf(source)).toEqual(['windowSize', 'maxToRenderPerBatch'])
  })
})
