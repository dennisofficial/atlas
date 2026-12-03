import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'

const UI_NATIVE = join(import.meta.dir, '..')
const MOBILE_THREAD = join(import.meta.dir, '../../../../apps/mobile/src/thread/components')

interface IJsxElement {
  attributes: Map<string, string>
}

const jsxElementsOf = ({
  path,
  source,
  tag,
}: {
  path: string
  source: string
  tag: string
}): IJsxElement[] => {
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const elements: IJsxElement[] = []
  const visit = (node: ts.Node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const name = node.tagName.getText()
      if (name === tag) {
        const attributes = new Map<string, string>()
        for (const attribute of node.attributes.properties) {
          if (ts.isJsxAttribute(attribute)) {
            attributes.set(attribute.name.getText(), attribute.initializer?.getText() ?? 'true')
          }
        }
        elements.push({ attributes })
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return elements
}

const elementsIn = ({ file, tag }: { file: string; tag: string }): IJsxElement[] =>
  jsxElementsOf({ path: file, source: readFileSync(file, 'utf8'), tag })

const selectable = (elements: IJsxElement[]): IJsxElement[] =>
  elements.filter((element) => element.attributes.get('selectable') === 'true')

const monoTextsOf = (file: string): IJsxElement[] =>
  elementsIn({ file, tag: 'Text' }).filter(
    (element) => element.attributes.get('family') === '{EFontFamily.Mono}',
  )

const parameterDefaultsOf = ({
  file,
  name,
}: {
  file: string
  name: string
}): Map<string, string> => {
  const source = readFileSync(file, 'utf8')
  const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const defaults = new Map<string, string>()
  const visit = (node: ts.Node) => {
    if (
      ts.isVariableDeclaration(node) &&
      node.name.getText() === name &&
      node.initializer !== undefined &&
      ts.isArrowFunction(node.initializer)
    ) {
      const [parameter] = node.initializer.parameters
      if (parameter !== undefined && ts.isObjectBindingPattern(parameter.name)) {
        for (const element of parameter.name.elements) {
          if (element.initializer !== undefined) {
            defaults.set(element.name.getText(), element.initializer.getText())
          }
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(parsed)
  return defaults
}

const emptyHandlerNames = (file: string): string[] => {
  const source = readFileSync(file, 'utf8')
  const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const names: string[] = []
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
      const initializer = node.initializer
      const empty =
        initializer !== undefined &&
        ts.isArrowFunction(initializer) &&
        ts.isBlock(initializer.body) &&
        initializer.body.statements.length === 0
      if (empty) names.push(node.name.text)
    }
    ts.forEachChild(node, visit)
  }
  visit(parsed)
  return names
}

describe('trace line selection', () => {
  it('selects both runs of a trace line, so a held title or elapsed text selects natively', () => {
    const texts = elementsIn({ file: join(UI_NATIVE, 'trace.tsx'), tag: 'Text' })

    expect(texts.length).toBe(2)
    expect(selectable(texts).length).toBe(2)
  })

  it('keeps the title line free of press handlers, so a hold never starts a context menu', () => {
    const texts = elementsIn({ file: join(UI_NATIVE, 'trace.tsx'), tag: 'Text' })

    expect(texts.filter((text) => text.attributes.has('onPress'))).toEqual([])
    expect(texts.filter((text) => text.attributes.has('onLongPress'))).toEqual([])
  })

  it('keeps the row wrapped in one pressable that toggles it on a tap', () => {
    const pressables = elementsIn({ file: join(UI_NATIVE, 'trace.tsx'), tag: 'Pressable' })

    expect(pressables.length).toBe(1)
    expect(pressables[0]?.attributes.get('onPress')).toBe('{handlePress}')
  })

  it('gives the row a long press that does nothing, so a selection hold never toggles it', () => {
    const trace = join(UI_NATIVE, 'trace.tsx')
    const [pressable] = elementsIn({ file: trace, tag: 'Pressable' })

    expect(pressable?.attributes.get('onLongPress')).toBe('{handleLongPress}')
    expect(emptyHandlerNames(trace)).toContain('handleLongPress')
  })
})

describe('trace title width', () => {
  it('gives the title one line by default and lets the caller ask for more', () => {
    const trace = join(UI_NATIVE, 'trace.tsx')
    const lines = elementsIn({ file: trace, tag: 'Text' }).map((text) =>
      text.attributes.get('numberOfLines'),
    )

    expect(parameterDefaultsOf({ file: trace, name: 'TraceLine' }).get('titleLines')).toBe('1')
    expect(lines).toEqual(['{titleLines}', '{1}'])
  })

  it('draws the second line a step passes through', () => {
    const [line] = elementsIn({ file: join(UI_NATIVE, 'trace.tsx'), tag: 'TraceLine' })

    expect(line?.attributes.get('titleLines')).toBe('{titleLines}')
    expect(line?.attributes.get('detail')).toBe('{detail}')
  })
})

describe('reasoning selection', () => {
  it('selects the live tail and the finished body, so either thought can be copied', () => {
    const texts = elementsIn({ file: join(UI_NATIVE, 'reasoning.tsx'), tag: 'Text' })

    expect(texts.length).toBe(2)
    expect(selectable(texts).length).toBe(2)
  })
})

describe('detail selection', () => {
  it('keeps the tool output selectable while the tool title gains selection', () => {
    const output = monoTextsOf(join(MOBILE_THREAD, 'tool-row.tsx'))

    expect(output.length).toBe(1)
    expect(selectable(output).length).toBe(1)
  })

  it('keeps the diff rows and the dictated body selectable', () => {
    const bodies = monoTextsOf(join(MOBILE_THREAD, 'change-body.tsx'))

    expect(bodies.length).toBeGreaterThan(2)
    expect(selectable(bodies).length).toBe(bodies.length)
  })
})
