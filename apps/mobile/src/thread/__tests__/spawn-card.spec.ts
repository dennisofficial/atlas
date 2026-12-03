import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'

import type { SpawnItem } from '@dltech/atlas-client/transcript'
import { EAgentStatus } from '@dltech/atlas-core'

import { agentOpenerOf } from '../spawn-rows'
import type { SpawnRow } from '../rows'
import { ERowKind } from '../row-types'

const SRC = join(import.meta.dir, '../..')
const CARD = 'thread/components/spawn-card.tsx'

interface IJsxElement {
  attributes: Map<string, string>
  selfClosing: boolean
}

const jsxElementsOf = ({ path, tag }: { path: string; tag: string }): IJsxElement[] => {
  const source = readFileSync(join(SRC, path), 'utf8')
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const elements: IJsxElement[] = []
  const visit = (node: ts.Node) => {
    const opening = ts.isJsxElement(node) ? node.openingElement : node
    if (
      (ts.isJsxOpeningElement(opening) || ts.isJsxSelfClosingElement(opening)) &&
      opening.tagName.getText() === tag
    ) {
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

describe('the sub-agent card', () => {
  it('opens the sub-agent screen from the card line and keeps no toggled body', () => {
    const steps = jsxElementsOf({ path: CARD, tag: 'Step' })

    expect(steps).toHaveLength(1)
    expect(steps[0]?.attributes.get('onPress')).toBe('{handleOpenAgent}')
    expect(steps[0]?.selfClosing).toBe(true)
    expect(jsxElementsOf({ path: CARD, tag: 'AgentOpenLink' })).toHaveLength(0)
  })

  it('gives the title two lines and moves the elapsed time and the files to a second line', () => {
    const [step] = jsxElementsOf({ path: CARD, tag: 'Step' })
    const detail = step?.attributes.get('detail') ?? ''

    expect(step?.attributes.get('titleLines')).toBe('{2}')
    expect(step?.attributes.get('description')).toBeUndefined()
    expect(step?.attributes.get('meta')).toBeUndefined()
    expect(detail).toContain('spawnElapsedOf')
    expect(detail).toContain('FilesChangedSummary')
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
