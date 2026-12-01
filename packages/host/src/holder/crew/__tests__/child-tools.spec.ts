import { describe, expect, it } from 'bun:test'

import { InMemoryToolRegistry } from '@dltech/atlas-agent'
import {
  EToolEffect,
  TOOL_SEARCH_NAME,
  ToolDefinition,
  modelFacingDeclarationsOf,
  toThreadId,
  type ToolOutcome,
} from '@dltech/atlas-core'
import { z } from 'zod'

import { childToolsOf } from '../child-tools'

class ProbeTool extends ToolDefinition {
  readonly description: string
  readonly effect = EToolEffect.Read
  readonly deferred: true | undefined

  constructor(
    readonly name: string,
    deferred?: true,
    readonly inputSchema: z.ZodType = z.object({}),
  ) {
    super()
    this.description = `${name} probe`
    this.deferred = deferred
  }

  async invoke(): Promise<ToolOutcome> {
    return { ok: true, output: this.name, modelText: this.name }
  }
}

const registry = childToolsOf({
  base: new InMemoryToolRegistry([
    new ProbeTool('read'),
    new ProbeTool('mcp__docs__search', true, z.object({ query: z.string() })),
    new ProbeTool('mcp__secrets__write', true),
  ]),
  deny: ['mcp__secrets__write'],
})

const searchOutcomeOf = async (query: string) =>
  registry.find(TOOL_SEARCH_NAME)?.invoke({
    input: { query },
    signal: new AbortController().signal,
    idempotencyKey: 'k',
    projectDirectory: '/w',
    threadId: toThreadId('thread-1'),
  })

const searchTextOf = async (query: string): Promise<string> => {
  const outcome = await searchOutcomeOf(query)
  return outcome?.ok === true ? outcome.modelText : ''
}

describe('the tool registry a child agent runs on', () => {
  it('lets the child dispatch a deferred tool it is allowed without a search', async () => {
    const outcome = await registry.find('mcp__docs__search')?.invoke({
      input: {},
      signal: new AbortController().signal,
      idempotencyKey: 'k',
      projectDirectory: '/w',
      threadId: toThreadId('thread-1'),
    })

    expect(outcome).toMatchObject({ ok: true, output: 'mcp__docs__search' })
  })

  it('leaves a deferred tool the child is denied out of the search for it', async () => {
    const text = await searchTextOf('secrets')

    expect(text).not.toContain('mcp__secrets__write')
    expect(text).toContain('mcp__docs__search')
  })

  it('discovers a deferred tool the child is allowed, and none it is denied', async () => {
    const outcome = await searchOutcomeOf('docs')

    expect(outcome).toMatchObject({ ok: true, discoveredTools: ['mcp__docs__search'] })
    expect(outcome?.ok === true ? outcome.modelText : '').toContain('mcp__docs__search')
  })

  it('leaves a deferred tool the child is denied out of the empty-query listing', async () => {
    const text = await searchTextOf('')

    expect(text).not.toContain('mcp__secrets__write')
    expect(text).toContain('mcp__docs__search')
  })

  it('keeps a denied tool out of dispatch and the model-facing list', () => {
    expect(registry.find('mcp__secrets__write')).toBeUndefined()
    expect(modelFacingDeclarationsOf(registry.declarations()).map((entry) => entry.name)).toEqual([
      'read',
      TOOL_SEARCH_NAME,
    ])
  })
})
