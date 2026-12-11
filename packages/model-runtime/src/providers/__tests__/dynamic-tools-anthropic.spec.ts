import { describe, expect, it } from 'bun:test'

import { EEffort } from '@dltech/atlas-core'

import { runModelStream } from '../../ai-sdk-model-port'
import { createProviderModel } from '..'
import {
  ANTHROPIC_STREAM,
  assistantSearch,
  bodyOf,
  prompt,
  requestToolNames,
  searchResult,
  task,
  TOOLS,
} from './dynamic-tools-fixtures'
import { apiKey, fakeFetch, FakeCredentials } from './provider-fixtures'

describe('the anthropic wire payload with durably selected MCP tools', () => {
  it('sends the selected definition ordinarily and emits no openai loading options', async () => {
    const http = fakeFetch([{ body: ANTHROPIC_STREAM }])
    const model = createProviderModel({
      ref: { providerId: 'anthropic', modelId: 'claude-sonnet-4-6' },
      credentials: new FakeCredentials([apiKey('sk-ant-1')]),
      effort: () => EEffort.Medium,
      fetch: http.fetch,
    })

    await runModelStream({
      model,
      prompt: prompt({ provider: 'anthropic', messages: [task, assistantSearch, searchResult] }),
      tools: TOOLS,
      signal: new AbortController().signal,
    })

    expect(requestToolNames(bodyOf(http.requests[0]))).toEqual(['tool_search', 'mcp_lookup'])
    const wire = JSON.stringify(http.requests[0]?.body)
    expect(wire).not.toContain('additional_tools')
    expect(wire).not.toContain('omitFromRequestTools')
    expect(wire).not.toContain('discoveredTools')
    expect(wire).not.toContain('mcp_other')
  })
})
