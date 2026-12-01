import { describe, expect, it } from 'bun:test'

import { activeDeclarationsOf, toolSearchAnswerOf } from '../deferred'
import { declaration, declarations, readFile, shownNamesOf } from './discovery-fixtures'

describe('the discovery answer', () => {
  it('names exactly the ranked matches it shows', () => {
    const answer = toolSearchAnswerOf({ declarations, query: 'search' })

    expect(answer.discoveredTools).toEqual(['mcp__wispr-flow__search_meetings'])
    expect(shownNamesOf(answer.text)).toEqual(answer.discoveredTools)
  })

  it('caps the named tools at the five it shows', () => {
    const many = Array.from({ length: 7 }, (_unused, index) =>
      declaration({ name: `mcp__docs__tool_${index}`, description: 'documents', deferred: true }),
    )

    const answer = toolSearchAnswerOf({ declarations: many, query: 'documents' })

    expect(answer.discoveredTools).toEqual([
      'mcp__docs__tool_0',
      'mcp__docs__tool_1',
      'mcp__docs__tool_2',
      'mcp__docs__tool_3',
      'mcp__docs__tool_4',
    ])
  })

  it('activates nothing for an empty query or a query that matches nothing', () => {
    expect(toolSearchAnswerOf({ declarations, query: '' }).discoveredTools).toEqual([])
    expect(toolSearchAnswerOf({ declarations, query: 'kubernetes' }).discoveredTools).toEqual([])
    expect(toolSearchAnswerOf({ declarations: [readFile], query: '' }).discoveredTools).toEqual([])
  })
})

describe('the declarations a model sees after discovery', () => {
  it('keeps the eager prefix and adds only the selected deferred tools', () => {
    expect(
      activeDeclarationsOf({ declarations, selected: ['mcp__posthog__exec'] }).map(
        (entry) => entry.name,
      ),
    ).toEqual(['read', 'mcp__posthog__exec'])
  })

  it('appends the selected tools in first-discovery order', () => {
    expect(
      activeDeclarationsOf({
        declarations,
        selected: ['routine', 'mcp__posthog__exec'],
      }).map((entry) => entry.name),
    ).toEqual(['read', 'routine', 'mcp__posthog__exec'])
  })

  it('ignores a name that is not a deferred declaration and never loads an unselected one', () => {
    const active = activeDeclarationsOf({
      declarations,
      selected: ['mcp__posthog__exec', 'mcp__posthog__exec', 'not_a_tool'],
    })

    expect(active.map((entry) => entry.name)).toEqual(['read', 'mcp__posthog__exec'])
  })

  it('shows only the eager declarations when nothing is selected', () => {
    expect(activeDeclarationsOf({ declarations, selected: [] }).map((entry) => entry.name)).toEqual(
      ['read'],
    )
  })
})
