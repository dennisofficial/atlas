import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'

import { EAgentStatus } from '@dltech/atlas-core'
import type { SpawnItem } from '@dltech/atlas-client/transcript'

import { ERowKind } from '../row-types'
import { agentOpenerOf } from '../spawn-rows'
import type { SpawnRow } from '../rows'

const SRC = join(import.meta.dir, '../..')
const ROW = 'thread/components/spawn-row.tsx'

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

const spawnOf = (extra: Partial<SpawnItem> = {}): SpawnRow => ({
  kind: ERowKind.Spawn,
  id: 'evt_spawn',
  agentId: 'thr_child',
  agentType: 'explore',
  intent: 'vault audit',
  status: EAgentStatus.Running,
  at: '2026-11-08T20:00:03.000Z',
  ...extra,
})

describe('the sub-agent row', () => {
  it('is one pressable line that opens the agent and never an ActivityIndicator', () => {
    const source = readFileSync(join(SRC, ROW), 'utf8')
    const pressables = jsxElementsOf({ path: ROW, tag: 'Pressable' })

    expect(source).not.toContain('ActivityIndicator')
    expect(pressables).toHaveLength(1)
    expect(pressables[0]?.attributes.get('onPress')).toBe('{handleOpen}')
    expect(pressables[0]?.attributes.get('accessibilityRole')).toBe('"button"')
  })

  it('draws the status glyph, the model mark, the files and the chevron', () => {
    expect(jsxElementsOf({ path: ROW, tag: 'Spinner' }).length).toBeGreaterThan(0)
    expect(jsxElementsOf({ path: ROW, tag: 'BrandMark' }).length).toBeGreaterThan(0)
    expect(jsxElementsOf({ path: ROW, tag: 'FilesChangedSummary' }).length).toBeGreaterThan(0)

    const chevrons = jsxElementsOf({ path: ROW, tag: 'Icon' })
    expect(chevrons.some((element) => element.attributes.get('icon') === '{ChevronRight}')).toBe(
      true,
    )
  })

  it('keeps the title and the detail to a single line each', () => {
    const single = jsxElementsOf({ path: ROW, tag: 'Text' }).filter(
      (element) => element.attributes.get('numberOfLines') === '{1}',
    )

    expect(single.length).toBeGreaterThanOrEqual(2)
  })
})

describe('agentOpenerOf', () => {
  it('opens the row agent when the transcript offers a handler', () => {
    const opened: string[] = []
    const open = agentOpenerOf({
      row: spawnOf(),
      onOpenAgent: (agentId) => opened.push(agentId),
    })

    open?.()

    expect(opened).toEqual(['thr_child'])
  })

  it('is not pressable without a handler or an agent id', () => {
    expect(agentOpenerOf({ row: spawnOf() })).toBeUndefined()
    expect(
      agentOpenerOf({ row: spawnOf({ agentId: '' }), onOpenAgent: () => undefined }),
    ).toBeUndefined()
  })
})
