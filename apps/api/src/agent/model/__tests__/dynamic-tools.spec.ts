import { describe, expect, it } from 'bun:test'
import { z } from 'zod'

import {
  EToolEffect,
  type Message,
  type ProviderPrompt,
  type ToolDeclaration,
} from '@dltech/atlas-core'

import { withDiscoveredTools } from '../dynamic-tools'

const search: ToolDeclaration = {
  name: 'tool_search',
  description: 'Search the deferred catalogue',
  effect: EToolEffect.Read,
  inputSchema: z.strictObject({ query: z.string() }),
}

const lookup: ToolDeclaration = {
  name: 'mcp_lookup',
  description: 'An MCP tool carrying the server schema',
  effect: EToolEffect.Read,
  deferred: true,
  inputSchema: z.record(z.string(), z.unknown()),
  jsonSchema: { type: 'object', properties: { query: { type: 'string' } } },
}

const other: ToolDeclaration = {
  name: 'mcp_other',
  description: 'A second deferred MCP tool',
  effect: EToolEffect.Read,
  deferred: true,
  inputSchema: z.strictObject({ value: z.string() }),
}

const prompt = (args: { provider?: string; messages: readonly Message[] }): ProviderPrompt => ({
  instructions: [],
  messages: args.messages,
  provider: { id: args.provider ?? 'openai', modelId: 'gpt-5.6' },
})

const searchResult = (args: {
  discoveredTools?: readonly string[]
  output?: 'text' | 'error-text'
  providerOptions?: ProviderPrompt['messages'][number]['providerOptions']
}): Message => ({
  role: 'tool',
  content: [
    {
      type: 'tool-result',
      toolCallId: 'call-1',
      toolName: 'tool_search',
      output:
        args.output === 'error-text'
          ? { type: 'error-text', value: 'the search failed' }
          : { type: 'text', value: 'Found mcp_lookup.' },
      ...(args.discoveredTools === undefined ? {} : { discoveredTools: args.discoveredTools }),
      ...(args.providerOptions === undefined ? {} : { providerOptions: args.providerOptions }),
    },
  ],
})

const additionsOf = (message: Message | undefined): readonly unknown[] => {
  const part = message?.content[0]
  const listed =
    part?.type === 'tool-result' ? part.providerOptions?.['openai']?.['additionalTools'] : undefined
  return Array.isArray(listed) ? listed : []
}

const declarations = [search, lookup, other]

describe('withDiscoveredTools', () => {
  it('leaves a non-openai prompt untouched and omits nothing', () => {
    const source = prompt({
      provider: 'anthropic',
      messages: [searchResult({ discoveredTools: ['mcp_lookup'] })],
    })

    const result = withDiscoveredTools({ prompt: source, tools: declarations })

    expect(result.prompt).toBe(source)
    expect(result.omittedTools.size).toBe(0)
  })

  it('loads a discovered deferred definition right after its search result', () => {
    const source = prompt({ messages: [searchResult({ discoveredTools: ['mcp_lookup'] })] })

    const result = withDiscoveredTools({ prompt: source, tools: declarations })

    expect(additionsOf(result.prompt.messages[0])).toEqual([
      {
        type: 'function',
        name: 'mcp_lookup',
        description: 'An MCP tool carrying the server schema',
        parameters: { type: 'object', properties: { query: { type: 'string' } } },
      },
    ])
    expect([...result.omittedTools]).toEqual(['mcp_lookup'])
    expect(result.prompt.messages).not.toBe(source.messages)
    expect(additionsOf(source.messages[0])).toEqual([])
  })

  it('ignores eager tools, tools it was not given and failed searches', () => {
    const source = prompt({
      messages: [
        searchResult({ discoveredTools: ['tool_search', 'much_later'] }),
        searchResult({ discoveredTools: ['mcp_lookup'], output: 'error-text' }),
      ],
    })

    const result = withDiscoveredTools({ prompt: source, tools: declarations })

    expect(result.prompt).toEqual(source)
    expect(result.omittedTools.size).toBe(0)
  })

  it('loads each tool once, at the first position that discovered it', () => {
    const firstLoading = searchResult({ discoveredTools: ['mcp_lookup', 'mcp_other'] })
    const repeated = searchResult({ discoveredTools: ['mcp_lookup'] })
    const source = prompt({
      messages: [firstLoading, { role: 'assistant', content: [] }, repeated],
    })

    const result = withDiscoveredTools({ prompt: source, tools: declarations })

    expect(
      additionsOf(result.prompt.messages[0]).map((entry) => (entry as { name: string }).name),
    ).toEqual(['mcp_lookup', 'mcp_other'])
    expect(additionsOf(result.prompt.messages[2])).toEqual([])
    expect(result.prompt.messages[2]).toBe(repeated)
    expect(result.omittedTools).toEqual(new Set(['mcp_lookup', 'mcp_other']))
  })

  it('sends nothing extra when the history no longer carries the loading position', () => {
    const compacted = prompt({
      messages: [
        {
          role: 'tool',
          content: [
            {
              type: 'tool-result',
              toolCallId: 'call-9',
              toolName: 'mcp_lookup',
              output: { type: 'text', value: '{"ok":true}' },
            },
          ],
        },
      ],
    })

    const result = withDiscoveredTools({ prompt: compacted, tools: declarations })

    expect(result.prompt).toBe(compacted)
    expect(result.omittedTools.size).toBe(0)
  })

  it('keeps a tool omitted when its loading entry is already in the prompt', () => {
    const listed = {
      type: 'function',
      name: 'mcp_lookup',
      description: 'An MCP tool carrying the server schema',
      parameters: { type: 'object', properties: { query: { type: 'string' } } },
    }
    const source = prompt({
      messages: [searchResult({ providerOptions: { openai: { additionalTools: [listed] } } })],
    })

    const result = withDiscoveredTools({ prompt: source, tools: declarations })

    expect(result.prompt).toBe(source)
    expect(result.prompt.messages).toBe(source.messages)
    expect(additionsOf(result.prompt.messages[0])).toEqual([listed])
    expect(result.omittedTools).toEqual(new Set(['mcp_lookup']))
  })

  it('drops a repeated loading entry from a later result', () => {
    const listed = {
      type: 'function',
      name: 'mcp_lookup',
      description: 'An MCP tool carrying the server schema',
      parameters: { type: 'object', properties: { query: { type: 'string' } } },
    }
    const source = prompt({
      messages: [
        searchResult({ discoveredTools: ['mcp_lookup'] }),
        {
          role: 'tool',
          content: [
            {
              type: 'tool-result',
              toolCallId: 'call-2',
              toolName: 'mcp_lookup',
              output: { type: 'text', value: '{"ok":true}' },
              providerOptions: {
                openai: { additionalTools: [listed] },
                anthropic: { cacheControl: { type: 'ephemeral' } },
              },
            },
          ],
        },
      ],
    })

    const result = withDiscoveredTools({ prompt: source, tools: declarations })

    expect(additionsOf(result.prompt.messages[0])).toHaveLength(1)
    expect(additionsOf(result.prompt.messages[1])).toEqual([])
    const part = result.prompt.messages[1]?.content[0]
    expect(part?.providerOptions?.['anthropic']).toEqual({ cacheControl: { type: 'ephemeral' } })
    expect(part?.providerOptions?.['openai']).toBeUndefined()
    expect(result.omittedTools).toEqual(new Set(['mcp_lookup']))
  })

  it('keeps unrelated provider options and existing loading entries', () => {
    const existing = {
      type: 'function',
      name: 'mcp_other',
      description: 'A second deferred MCP tool',
      parameters: { type: 'object', properties: { value: { type: 'string' } } },
    }
    const source = prompt({
      messages: [
        searchResult({
          discoveredTools: ['mcp_lookup'],
          providerOptions: {
            anthropic: { cacheControl: { type: 'ephemeral' } },
            openai: { additionalTools: [existing] },
          },
        }),
      ],
    })

    const result = withDiscoveredTools({ prompt: source, tools: declarations })

    const part = result.prompt.messages[0]?.content[0]
    expect(part?.providerOptions?.['anthropic']).toEqual({ cacheControl: { type: 'ephemeral' } })
    expect(additionsOf(result.prompt.messages[0])).toEqual([
      existing,
      {
        type: 'function',
        name: 'mcp_lookup',
        description: 'An MCP tool carrying the server schema',
        parameters: { type: 'object', properties: { query: { type: 'string' } } },
      },
    ])
    expect(result.omittedTools).toEqual(new Set(['mcp_lookup', 'mcp_other']))
  })
})
