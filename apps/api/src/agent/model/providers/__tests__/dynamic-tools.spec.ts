import { describe, expect, it } from 'bun:test'

import { toCallId, type Message } from '@dltech/atlas-core'

import {
  assistantLookup,
  assistantSearch,
  bodyOf,
  CALL_STREAM,
  loadingItems,
  lookupResult,
  oauth,
  requestToolNames,
  runOpenAiStream,
  search,
  searchResult,
  task,
  TEXT_STREAM,
} from './dynamic-tools-fixtures'
import { apiKey, fakeFetch } from './provider-fixtures'

const duplicatedLookupResult: Message = {
  role: 'tool',
  content: [
    {
      type: 'tool-result',
      toolCallId: 'call-2',
      toolName: 'mcp_lookup',
      output: { type: 'text', value: '{"ok":true}' },
      providerOptions: {
        openai: {
          additionalTools: [
            {
              type: 'function',
              name: 'mcp_lookup',
              description: 'An MCP tool carrying the server schema',
              parameters: { type: 'object', properties: { query: { type: 'string' } } },
            },
          ],
        },
      },
    },
  ],
}

describe('the openai wire payload with durably selected MCP tools', () => {
  it('carries no MCP schema before a search and loads only the selected tool after it', async () => {
    const http = fakeFetch([{ body: TEXT_STREAM }, { body: TEXT_STREAM }])

    await runOpenAiStream({
      http,
      credential: apiKey('sk-1'),
      messages: [task],
      tools: [search],
    })
    await runOpenAiStream({
      http,
      credential: apiKey('sk-1'),
      messages: [task, assistantSearch, searchResult],
    })

    const [before, after] = http.requests
    expect(requestToolNames(bodyOf(before))).toEqual(['tool_search'])
    expect(JSON.stringify(before?.body)).not.toContain('mcp_lookup')

    const body = bodyOf(after)
    expect(requestToolNames(body)).toEqual(['tool_search'])

    const input = body.input ?? []
    const searchOutput = input.findIndex((item) => item.type === 'function_call_output')
    expect(searchOutput).toBeGreaterThan(-1)
    expect(input[searchOutput + 1]).toEqual({
      type: 'additional_tools',
      role: 'developer',
      tools: [
        {
          type: 'function',
          name: 'mcp_lookup',
          description: 'An MCP tool carrying the server schema',
          parameters: { type: 'object', properties: { query: { type: 'string' } } },
          strict: false,
        },
      ],
    })
    expect(JSON.stringify(after?.body)).not.toContain('mcp_other')
    expect(JSON.stringify(after?.body)).not.toContain('discoveredTools')
    expect(JSON.stringify(after?.body)).not.toContain('tool_search_')
  })

  it('keeps the loaded tool callable, with its arguments parsed', async () => {
    const http = fakeFetch([{ body: CALL_STREAM }])

    const result = await runOpenAiStream({
      http,
      credential: apiKey('sk-1'),
      messages: [task, assistantSearch, searchResult],
    })

    expect(result.toolCalls).toEqual([
      {
        callId: toCallId('call-model-9'),
        name: 'mcp_lookup',
        input: { query: 'needle' },
        precedingParts: 0,
      },
    ])
  })

  it('loads the same way on the api key and the codex plan routes', async () => {
    const apiKeyHttp = fakeFetch([{ body: TEXT_STREAM }])
    const codexHttp = fakeFetch([{ body: TEXT_STREAM }])

    await runOpenAiStream({
      http: apiKeyHttp,
      credential: apiKey('sk-1'),
      messages: [task, assistantSearch, searchResult],
    })
    await runOpenAiStream({
      http: codexHttp,
      credential: oauth(),
      messages: [task, assistantSearch, searchResult],
    })

    expect(apiKeyHttp.requests[0]?.url).toBe('https://api.openai.com/v1/responses')
    expect(codexHttp.requests[0]?.url).toBe('https://chatgpt.com/backend-api/codex/responses')
    for (const http of [apiKeyHttp, codexHttp]) {
      const body = bodyOf(http.requests[0])
      expect(requestToolNames(body)).toEqual(['tool_search'])
      expect(loadingItems(body).map((item) => item.tools?.map((tool) => tool.name))).toEqual([
        ['mcp_lookup'],
      ])
    }
  })

  it('replays one loading item, at its original position, on later history', async () => {
    const http = fakeFetch([{ body: TEXT_STREAM }])

    await runOpenAiStream({
      http,
      credential: apiKey('sk-1'),
      messages: [task, assistantSearch, searchResult, assistantLookup, lookupResult],
    })

    const body = bodyOf(http.requests[0])
    const input = body.input ?? []
    const outputs = input.flatMap((item, index) =>
      item.type === 'function_call_output' ? [index] : [],
    )
    expect(outputs).toHaveLength(2)
    expect(loadingItems(body)).toHaveLength(1)
    expect(input[(outputs[0] as number) + 1]?.type).toBe('additional_tools')
    expect(input[(outputs[1] as number) + 1]?.type).not.toBe('additional_tools')
  })

  it('keeps one loading definition when a later result repeats it', async () => {
    const http = fakeFetch([{ body: TEXT_STREAM }])

    await runOpenAiStream({
      http,
      credential: apiKey('sk-1'),
      messages: [task, assistantSearch, searchResult, assistantLookup, duplicatedLookupResult],
    })

    const body = bodyOf(http.requests[0])
    const items = loadingItems(body)
    expect(items).toHaveLength(1)
    expect(items[0]?.tools?.map((tool) => tool.name)).toEqual(['mcp_lookup'])

    const input = body.input ?? []
    const outputs = input.flatMap((item, index) =>
      item.type === 'function_call_output' ? [index] : [],
    )
    expect(input[(outputs[0] as number) + 1]?.type).toBe('additional_tools')
    expect(requestToolNames(body)).toEqual(['tool_search'])
  })

  it('sends a selected tool top-level again when its loading position is gone', async () => {
    const http = fakeFetch([{ body: TEXT_STREAM }])

    await runOpenAiStream({
      http,
      credential: apiKey('sk-1'),
      messages: [task, assistantLookup, lookupResult],
    })

    const body = bodyOf(http.requests[0])
    expect(loadingItems(body)).toEqual([])
    expect(requestToolNames(body).sort()).toEqual(['mcp_lookup', 'tool_search'])
    expect(JSON.stringify(http.requests[0]?.body)).not.toContain('mcp_other')
  })
})
