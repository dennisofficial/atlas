import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'

const SRC = join(import.meta.dir, '../..')
const GROUP = 'thread/components/spawn-group.tsx'

interface IJsxElement {
  attributes: Map<string, string>
  selfClosing: boolean
}

const jsxElementsOf = ({ path, tag }: { path: string; tag: string }): IJsxElement[] => {
  const source = readFileSync(join(SRC, path), 'utf8')
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const elements: IJsxElement[] = []
  const visit = (node: ts.Node) => {
    const opening = ts.isJsxElement(node)
      ? node.openingElement
      : ts.isJsxSelfClosingElement(node)
        ? node
        : undefined
    if (opening !== undefined && opening.tagName.getText() === tag) {
      elements.push({
        attributes: new Map(
          opening.attributes.properties
            .filter(ts.isJsxAttribute)
            .map((attribute) => [attribute.name.getText(), attribute.initializer?.getText() ?? '']),
        ),
        selfClosing: ts.isJsxSelfClosingElement(opening),
      })
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return elements
}

describe('the sub-agent group', () => {
  it('has one header pressable that toggles the group', () => {
    const pressables = jsxElementsOf({ path: GROUP, tag: 'Pressable' })
    const header = pressables.find((element) => element.attributes.get('onPress') === '{onToggle}')

    expect(header).toBeDefined()
    expect(header?.attributes.get('accessibilityState')).toBe('{{ expanded: group.open }}')
  })

  it('offers a show-all pressable for the hidden settled members', () => {
    const source = readFileSync(join(SRC, GROUP), 'utf8')

    expect(source).toContain('Show all')
    expect(source).toContain('SPAWN_LIST_CAP')
  })

  it('shows the model tiles, the span and a rotating chevron', () => {
    expect(jsxElementsOf({ path: GROUP, tag: 'BrandMark' }).length).toBeGreaterThan(0)

    const icons = jsxElementsOf({ path: GROUP, tag: 'Icon' })
    expect(icons.some((element) => element.attributes.get('icon') === '{ChevronRight}')).toBe(true)
  })

  it('renders the member rows below the header', () => {
    expect(jsxElementsOf({ path: GROUP, tag: 'SpawnRowView' }).length).toBe(1)
  })
})
