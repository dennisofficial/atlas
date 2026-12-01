import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'

type JsxNode = ts.JsxElement | ts.JsxSelfClosingElement

const DETAILS_DIR = join(import.meta.dir, '..')
const TRAILING = /(?<![\w.])trailing\b/

const isJsxNode = (node: ts.Node): node is JsxNode =>
  ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)

const tagNameOf = (node: ts.Node): string | null => {
  if (!isJsxNode(node)) return null
  const tag = ts.isJsxElement(node) ? node.openingElement.tagName : node.tagName
  return ts.isIdentifier(tag) ? tag.text : null
}

const attributesOf = (node: JsxNode): ts.JsxAttributes =>
  (ts.isJsxElement(node) ? node.openingElement : node).attributes

const attributeOf = (node: JsxNode, name: string): ts.JsxAttribute | undefined =>
  attributesOf(node).properties.find(
    (property): property is ts.JsxAttribute =>
      ts.isJsxAttribute(property) && property.name.getText() === name,
  )

const attributeTextOf = (node: JsxNode, name: string): string | null => {
  const attribute = attributeOf(node, name)
  if (attribute === undefined) return null
  return attribute.initializer === undefined ? '' : attribute.initializer.getText()
}

const nodesIn = (root: ts.Node): ts.Node[] => {
  const found: ts.Node[] = []
  const visit = (node: ts.Node) => {
    found.push(node)
    ts.forEachChild(node, visit)
  }
  visit(root)
  return found
}

const jsxNodesIn = (root: ts.Node): JsxNode[] => {
  const found: JsxNode[] = []
  const visit = (node: ts.Node) => {
    if (isJsxNode(node)) found.push(node)
    ts.forEachChild(node, visit)
  }
  visit(root)
  return found
}

const ancestorsOf = (node: ts.Node): ts.Node[] => {
  const found: ts.Node[] = []
  let held = node.parent
  while (held !== undefined) {
    found.push(held)
    held = held.parent
  }
  return found
}

const enclosingJsxOf = (node: ts.Node): JsxNode | undefined => ancestorsOf(node).find(isJsxNode)

const isIdentifier = (node: ts.Node): node is ts.Identifier => ts.isIdentifier(node)

const isJsxExpression = (node: ts.Node): node is ts.JsxExpression => ts.isJsxExpression(node)

const jsxTextIn = (root: ts.Node): string[] =>
  nodesIn(root)
    .filter(isJsxExpression)
    .map((node) => node.getText())

const identifierUsages = (root: ts.Node): string[] =>
  nodesIn(root)
    .filter(isIdentifier)
    .map((node) => node.text)

const declarationsOf = (file: ts.SourceFile, name: string): ts.VariableDeclaration | undefined => {
  let found: ts.VariableDeclaration | undefined
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === name) {
      found = node
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return found
}

const pressableNamesTrailing = ({ path, source }: { path: string; source: string }): string[] => {
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  return jsxNodesIn(file)
    .filter((node) => tagNameOf(node) === 'Pressable')
    .flatMap((node) => {
      const inPressable = jsxTextIn(node)
      const reachable = identifierUsages(node).flatMap((name) => {
        const declaration = declarationsOf(file, name)
        return declaration === undefined ? [] : jsxTextIn(declaration)
      })
      const hits = [...inPressable, ...reachable].filter((text) => TRAILING.test(text))
      if (hits.length === 0) return []
      const { line } = file.getLineAndCharacterOfPosition(node.getStart())
      return [`${path}:${line + 1}`]
    })
}

const detailsRowAttributesIn = ({ path, source }: { path: string; source: string }) => {
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  return jsxNodesIn(file)
    .filter((node) => tagNameOf(node) === 'DetailsRow')
    .map((node) => ({
      drillIn: attributeTextOf(node, 'drillIn'),
      icon: attributeTextOf(node, 'icon'),
    }))
}

const section = (path: string) => ({
  path,
  source: readFileSync(join(DETAILS_DIR, path), 'utf8'),
})

const primitive = section('primitives/details-row.tsx')
const primitiveTree = ts.createSourceFile(
  primitive.path,
  primitive.source,
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
)

describe('DetailsRow trailing slot', () => {
  it('keeps every trailing action outside the navigation pressable', () => {
    expect(pressableNamesTrailing(primitive)).toEqual([])
  })

  it('renders the trailing slot as a sibling of the navigation pressable', () => {
    const slot = nodesIn(primitiveTree).find(
      (node) =>
        ts.isJsxExpression(node) &&
        node.expression !== undefined &&
        ts.isConditionalExpression(node.expression) &&
        node.expression.condition.getText() === 'trailing === undefined',
    )
    expect(slot).toBeDefined()
    const holder = slot === undefined ? undefined : enclosingJsxOf(slot)
    expect(holder === undefined ? null : tagNameOf(holder)).toBe('View')
    const holderAncestors = holder === undefined ? [] : ancestorsOf(holder)
    expect(holderAncestors.filter((node) => tagNameOf(node) === 'Pressable')).toEqual([])
  })

  it('catches a pressable that contains the trailing slot or a value holding it', () => {
    const inline = `
const A = () => (
  <View style={styles.row}>
    <Pressable onPress={onPress}>{trailing === undefined ? null : trailing}</Pressable>
  </View>
)
`
    const shared = `
const A = () => {
  const body = <>{trailing}</>
  return <View style={styles.row}><Pressable onPress={onPress}>{body}</Pressable></View>
}
`
    expect(pressableNamesTrailing({ path: 'a.tsx', source: inline })).toEqual(['a.tsx:4'])
    expect(pressableNamesTrailing({ path: 'a.tsx', source: shared })).toEqual(['a.tsx:4'])
    expect(pressableNamesTrailing({ path: 'a.tsx', source: primitive.source })).toEqual([])
  })
})

describe('DetailsRow press target', () => {
  it('makes the navigation target the only press target and labels it', () => {
    const pressables = jsxNodesIn(primitiveTree).filter((node) => tagNameOf(node) === 'Pressable')
    const pressTargets = jsxNodesIn(primitiveTree).filter(
      (node) => attributeOf(node, 'onPress') !== undefined,
    )
    expect(pressables.length).toBe(1)
    expect(pressTargets).toEqual(pressables)
    const [pressable] = pressables
    expect(pressable).toBeDefined()
    if (pressable === undefined) return
    expect(attributeTextOf(pressable, 'accessibilityRole')).toBe('"button"')
    expect(attributeTextOf(pressable, 'accessibilityLabel')).toContain('title')
  })

  it('draws the drill-in chevron only from drillIn and hides it from accessibility', () => {
    const chevron = jsxNodesIn(primitiveTree).find(
      (node) => attributeTextOf(node, 'icon') === '{ChevronRight}',
    )
    expect(chevron).toBeDefined()
    if (chevron === undefined) return
    const holder = enclosingJsxOf(chevron)
    expect(holder === undefined ? null : tagNameOf(holder)).toBe('View')
    if (holder === undefined) return
    expect(attributeTextOf(holder, 'accessibilityElementsHidden')).toBe('')
    expect(attributeTextOf(holder, 'importantForAccessibility')).toBe('"no-hide-descendants"')
    const conditions = ancestorsOf(holder)
      .filter((node) => ts.isConditionalExpression(node))
      .map((node) => (ts.isConditionalExpression(node) ? node.condition.getText() : null))
    expect(conditions).toEqual(['drillIn'])
  })
})

describe('details sections drill in', () => {
  it('gives file rows a chevron and keeps the folder toggle glyph', () => {
    const rows = detailsRowAttributesIn(section('sections/context-section.tsx'))
    expect(rows.length).toBe(1)
    expect(rows[0]?.drillIn).toBe('{!row.isDirectory}')
    expect(rows[0]?.icon).toContain('row.isDirectory')
  })

  it('gives service, background and sub-agent rows a chevron', () => {
    for (const path of [
      'sections/services-section.tsx',
      'sections/background-section.tsx',
      'sections/crew-section.tsx',
    ]) {
      const rows = detailsRowAttributesIn(section(path))
      expect(rows.length).toBe(1)
      expect(rows[0]?.drillIn).toBe('')
    }
  })

  it('gives pull request rows no chevron because they open a browser', () => {
    const rows = detailsRowAttributesIn(section('sections/pull-requests-section.tsx'))
    expect(rows.length).toBe(1)
    expect(rows[0]?.drillIn).toBeNull()
  })
})
