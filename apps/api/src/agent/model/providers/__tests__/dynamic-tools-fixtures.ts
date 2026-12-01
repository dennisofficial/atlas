import { z } from 'zod'

import {
  EAuthKind,
  EEffort,
  EToolEffect,
  toAccountId,
  type Credential,
  type Message,
  type ProviderPrompt,
  type ToolDeclaration,
} from '@dltech/atlas-core'

import { runModelStream } from '../../ai-sdk-model-port'
import { createProviderModel } from '..'
import { type CapturedRequest, fakeFetch, FakeCredentials, sse } from './provider-fixtures'

const RESPONSE = { id: 'r1', created_at: 1, model: 'gpt-5.6' }

const completed = {
  ...RESPONSE,
  status: 'completed',
  output: [],
  usage: { input_tokens: 3, output_tokens: 3, total_tokens: 6 },
}

export const TEXT_STREAM = sse([
  { type: 'response.created', response: RESPONSE },
  {
    type: 'response.output_item.added',
    output_index: 0,
    item: { type: 'message', id: 'msg1', role: 'assistant', status: 'in_progress', content: [] },
  },
  {
    type: 'response.output_text.delta',
    item_id: 'msg1',
    output_index: 0,
    content_index: 0,
    delta: 'ok',
  },
  {
    type: 'response.output_item.done',
    output_index: 0,
    item: {
      type: 'message',
      id: 'msg1',
      role: 'assistant',
      status: 'completed',
      content: [{ type: 'output_text', text: 'ok', annotations: [] }],
    },
  },
  { type: 'response.completed', response: completed },
])

export const CALL_STREAM = sse([
  { type: 'response.created', response: RESPONSE },
  {
    type: 'response.output_item.added',
    output_index: 0,
    item: {
      type: 'function_call',
      id: 'fc1',
      call_id: 'call-model-9',
      name: 'mcp_lookup',
      arguments: '',
      status: 'in_progress',
    },
  },
  {
    type: 'response.function_call_arguments.delta',
    item_id: 'fc1',
    output_index: 0,
    delta: '{"query":"needle"}',
  },
  {
    type: 'response.output_item.done',
    output_index: 0,
    item: {
      type: 'function_call',
      id: 'fc1',
      call_id: 'call-model-9',
      name: 'mcp_lookup',
      arguments: '{"query":"needle"}',
      status: 'completed',
    },
  },
  { type: 'response.completed', response: completed },
])

export const ANTHROPIC_STREAM = sse([
  {
    type: 'message_start',
    message: { id: 'm1', model: 'claude-sonnet-4-6', usage: { input_tokens: 3, output_tokens: 0 } },
  },
  { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
  { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'ok' } },
  { type: 'content_block_stop', index: 0 },
  { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 4 } },
  { type: 'message_stop' },
])

export const search: ToolDeclaration = {
  name: 'tool_search',
  description: 'Search the deferred catalogue',
  effect: EToolEffect.Read,
  inputSchema: z.strictObject({ query: z.string() }),
}

export const lookup: ToolDeclaration = {
  name: 'mcp_lookup',
  description: 'An MCP tool carrying the server schema',
  effect: EToolEffect.Read,
  deferred: true,
  inputSchema: z.record(z.string(), z.unknown()),
  jsonSchema: { type: 'object', properties: { query: { type: 'string' } } },
}

export const TOOLS = [search, lookup]

export const task: Message = { role: 'user', content: [{ type: 'text', text: 'find a tool' }] }

export const assistantSearch: Message = {
  role: 'assistant',
  content: [
    { type: 'tool-call', toolCallId: 'call-1', toolName: 'tool_search', input: { query: 'x' } },
  ],
}

export const searchResult: Message = {
  role: 'tool',
  content: [
    {
      type: 'tool-result',
      toolCallId: 'call-1',
      toolName: 'tool_search',
      output: { type: 'text', value: 'Found mcp_lookup.' },
      discoveredTools: ['mcp_lookup'],
    },
  ],
}

export const assistantLookup: Message = {
  role: 'assistant',
  content: [
    { type: 'tool-call', toolCallId: 'call-2', toolName: 'mcp_lookup', input: { query: 'x' } },
  ],
}

export const lookupResult: Message = {
  role: 'tool',
  content: [
    {
      type: 'tool-result',
      toolCallId: 'call-2',
      toolName: 'mcp_lookup',
      output: { type: 'text', value: '{"ok":true}' },
    },
  ],
}

export const prompt = (args: {
  messages: readonly Message[]
  provider?: string
}): ProviderPrompt => ({
  instructions: [],
  messages: args.messages,
  provider: { id: args.provider ?? 'openai', modelId: 'gpt-5.6' },
})

export const oauth = (): Credential => ({
  kind: EAuthKind.Oauth,
  accountId: toAccountId('acct-1'),
  accessToken: 'chatgpt-token',
  expiresAt: '2099-01-01T00:00:00Z',
  providerAccountId: 'chatgpt-acct',
})

export type WireItem = {
  type?: string
  role?: string
  name?: string
  call_id?: string
  tools?: readonly {
    type: string
    name: string
    description?: string
    parameters?: unknown
    strict?: boolean
  }[]
}

export type WireBody = { tools?: readonly { name?: string }[]; input?: readonly WireItem[] }

export const bodyOf = (request: CapturedRequest | undefined): WireBody => request?.body as WireBody

export const requestToolNames = (body: WireBody): string[] =>
  (body.tools ?? []).flatMap((entry) => (entry.name === undefined ? [] : [entry.name]))

export const loadingItems = (body: WireBody): readonly WireItem[] =>
  (body.input ?? []).filter((item) => item.type === 'additional_tools')

export const runOpenAiStream = async (args: {
  http: ReturnType<typeof fakeFetch>
  credential: Credential
  messages: readonly Message[]
  tools?: readonly ToolDeclaration[]
}) =>
  runModelStream({
    model: createProviderModel({
      ref: { providerId: 'openai', modelId: 'gpt-5.6' },
      credentials: new FakeCredentials([args.credential]),
      effort: () => EEffort.Medium,
      fetch: args.http.fetch,
    }),
    prompt: prompt({ messages: args.messages }),
    tools: args.tools ?? TOOLS,
    signal: new AbortController().signal,
  })
