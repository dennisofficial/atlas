import { describe, expect, it } from 'bun:test'

import {
  deferredDeclarationsOf,
  deferredListingTextOf,
  mcpPartsOf,
  modelFacingDeclarationsOf,
  serverListingTextOf,
  toolNamesByServerOf,
  toolSearchAnswerOf,
} from '../deferred'
import type { ToolDeclaration } from '../tool'
import { declaration, declarations, readFile, shownNamesOf } from './discovery-fixtures'

describe('the deferred filter', () => {
  it('drops deferred declarations from the model-facing list and keeps the order of the rest', () => {
    expect(modelFacingDeclarationsOf(declarations).map((entry) => entry.name)).toEqual(['read'])
  })

  it('picks out exactly the deferred ones', () => {
    expect(deferredDeclarationsOf(declarations).map((entry) => entry.name)).toEqual([
      'mcp__posthog__exec',
      'mcp__wispr-flow__search_meetings',
      'routine',
    ])
  })
})

describe('MCP tool names', () => {
  it('splits a bridge name into its server and tool', () => {
    expect(mcpPartsOf('mcp__wispr-flow__search_meetings')).toEqual({
      server: 'wispr-flow',
      tool: 'search_meetings',
    })
  })

  it('leaves names that are not bridge names alone', () => {
    expect(mcpPartsOf('read')).toBeUndefined()
    expect(mcpPartsOf('mcp__noseparator')).toBeUndefined()
  })

  it('groups deferred names by MCP server, and every other deferred tool under atlas', () => {
    expect([...toolNamesByServerOf(declarations)]).toEqual([
      ['posthog', ['mcp__posthog__exec']],
      ['wispr-flow', ['mcp__wispr-flow__search_meetings']],
      ['atlas', ['routine']],
    ])
    expect(deferredListingTextOf(declarations)).toBe(
      'atlas: routine\nposthog: mcp__posthog__exec\nwispr-flow: mcp__wispr-flow__search_meetings',
    )
  })
})

describe('the deferred listing text', () => {
  it('renders the same text whatever order the servers and tools arrive in', () => {
    const forward = new Map([
      ['wispr-flow', ['mcp__wispr-flow__b', 'mcp__wispr-flow__a']],
      ['posthog', ['mcp__posthog__exec']],
    ])
    const backward = new Map([
      ['posthog', ['mcp__posthog__exec']],
      ['wispr-flow', ['mcp__wispr-flow__a', 'mcp__wispr-flow__b']],
    ])

    expect(serverListingTextOf(forward)).toBe(serverListingTextOf(backward))
    expect(serverListingTextOf(forward)).toBe(
      'posthog: mcp__posthog__exec\nwispr-flow: mcp__wispr-flow__a, mcp__wispr-flow__b',
    )
  })
})

describe('tool_search text', () => {
  it('matches a word from the description and renders the name and the description without a schema', () => {
    const { text } = toolSearchAnswerOf({ declarations, query: 'posthog' })

    expect(text).toContain('1 deferred tool matched; callable on your next step:')
    expect(text).toContain('mcp__posthog__exec')
    expect(text).toContain('run any PostHog command')
    expect(text).not.toContain('"command"')
    expect(text).not.toContain('mcp__wispr-flow__search_meetings')
  })

  it('names a match that carries no description beyond its declaration', () => {
    const { text } = toolSearchAnswerOf({ declarations, query: 'transcripts' })

    expect(text).toContain('mcp__wispr-flow__search_meetings')
    expect(text).toContain('Search meetings and transcripts')
  })

  it('lists every deferred name by server for an empty query', () => {
    expect(toolSearchAnswerOf({ declarations, query: '' }).text).toBe(
      deferredListingTextOf(declarations),
    )
  })

  it('says nothing matched and still lists every deferred name', () => {
    const { text } = toolSearchAnswerOf({ declarations, query: 'kubernetes' })

    expect(text.startsWith('No deferred tool matched "kubernetes".')).toBe(true)
    expect(text).toContain('posthog: mcp__posthog__exec')
    expect(text).toContain('wispr-flow: mcp__wispr-flow__search_meetings')
  })

  it('shows at most five matches', () => {
    const many = Array.from({ length: 7 }, (_unused, index) =>
      declaration({ name: `mcp__docs__tool_${index}`, description: 'documents', deferred: true }),
    )

    const { text } = toolSearchAnswerOf({ declarations: many, query: 'documents' })

    expect(text).toContain('7 deferred tools matched; the first 5 are callable on your next step:')
    expect(text).toContain('mcp__docs__tool_4')
    expect(text).not.toContain('mcp__docs__tool_5')
  })

  it('says so when nothing is deferred', () => {
    expect(toolSearchAnswerOf({ declarations: [readFile], query: '' }).text).toBe(
      'no deferred tools are in this session.',
    )
  })
})

describe('tool_search relevance', () => {
  const descriptionOnly = (index: number): ToolDeclaration =>
    declaration({
      name: `mcp__docs__search_${index}`,
      description: 'Lists projects and documents',
      deferred: true,
    })

  it('shows a late list_projects name inside the five results, displacing later registration-order matches', () => {
    const distractors = Array.from({ length: 6 }, (_unused, index) => descriptionOnly(index))
    const listProjects = declaration({
      name: 'list_projects',
      description: 'List the Atlas projects',
      deferred: true,
    })

    const { text } = toolSearchAnswerOf({
      declarations: [...distractors, listProjects],
      query: 'list projects',
    })

    expect(text).toContain('7 deferred tools matched; the first 5 are callable on your next step:')
    expect(shownNamesOf(text)[0]).toBe('list_projects')
    expect(shownNamesOf(text)).not.toContain('mcp__docs__search_4')
    expect(shownNamesOf(text)).not.toContain('mcp__docs__search_5')
  })

  it('puts an exact name ahead of an exact MCP local tool name', () => {
    const mcpList = declaration({
      name: 'mcp__linear__list_projects',
      description: 'List the Linear projects',
      deferred: true,
    })
    const atlasList = declaration({
      name: 'list_projects',
      description: 'List the Atlas projects',
      deferred: true,
    })

    const { text } = toolSearchAnswerOf({
      declarations: [mcpList, atlasList],
      query: 'list projects',
    })

    expect(shownNamesOf(text)).toEqual(['list_projects', 'mcp__linear__list_projects'])
  })

  it('puts an exact MCP local tool name ahead of a description that carries the same words', () => {
    const named = declaration({
      name: 'mcp__wispr-flow__search_meetings',
      description: 'Search meetings and transcripts',
      deferred: true,
    })
    const mentioned = declaration({
      name: 'mcp__notes__lookup',
      description: 'Uses search meetings to find a note',
      deferred: true,
    })

    const { text } = toolSearchAnswerOf({
      declarations: [mentioned, named],
      query: 'search meetings',
    })

    expect(shownNamesOf(text)).toEqual(['mcp__wispr-flow__search_meetings', 'mcp__notes__lookup'])
  })

  it('puts an exact spawn_session name ahead of a description that names it', () => {
    const archive = declaration({
      name: 'archive_session',
      description: 'Archive a session; use spawn_session to start one',
      deferred: true,
    })
    const spawn = declaration({
      name: 'spawn_session',
      description: 'Spawn a child session',
      deferred: true,
    })

    const { text } = toolSearchAnswerOf({ declarations: [archive, spawn], query: 'spawn_session' })

    expect(shownNamesOf(text)).toEqual(['spawn_session', 'archive_session'])
  })

  it('ranks more query words in the local tool name first, and any name word ahead of a description-only match', () => {
    const manyWords = declaration({
      name: 'mcp__docs__list_all_projects',
      description: 'Everything',
      deferred: true,
    })
    const oneWord = declaration({
      name: 'mcp__docs__list',
      description: 'Covers projects too',
      deferred: true,
    })
    const described = declaration({
      name: 'mcp__docs__report',
      description: 'Lists projects',
      deferred: true,
    })

    const { text } = toolSearchAnswerOf({
      declarations: [described, oneWord, manyWords],
      query: 'list projects',
    })

    expect(shownNamesOf(text)).toEqual([
      'mcp__docs__list_all_projects',
      'mcp__docs__list',
      'mcp__docs__report',
    ])
  })

  it('keeps registration order when two matches are equally relevant', () => {
    const alpha = declaration({
      name: 'mcp__docs__alpha',
      description: 'Reads documents',
      deferred: true,
    })
    const beta = declaration({
      name: 'mcp__docs__beta',
      description: 'Writes documents',
      deferred: true,
    })

    const { text } = toolSearchAnswerOf({ declarations: [alpha, beta], query: 'documents' })

    expect(shownNamesOf(text)).toEqual(['mcp__docs__alpha', 'mcp__docs__beta'])
  })
})
