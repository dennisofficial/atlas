import { z } from 'zod'

import { EToolEffect, type ToolDeclaration } from '@dltech/atlas-core'

import { TEXT_STREAM } from './dynamic-tools-fixtures'
import { sse } from './provider-fixtures'

export type OriginalItem =
  | { type: 'reasoning'; id: string; summary: string; encrypted_content: string }
  | { type: 'function_call'; id: string; call_id: string; name: string; arguments: string }

export type SentItem =
  | { type: 'reasoning'; id: unknown; encrypted_content: unknown }
  | { type: 'function_call'; call_id: unknown; name: unknown }

export const INTERLEAVED_ITEMS: readonly OriginalItem[] = [
  { type: 'reasoning', id: 'rs_1', summary: 'Read both files first.', encrypted_content: 'enc-1' },
  {
    type: 'function_call',
    id: 'fc_1',
    call_id: 'call_a',
    name: 'read',
    arguments: '{"path":"a.ts"}',
  },
  {
    type: 'function_call',
    id: 'fc_2',
    call_id: 'call_b',
    name: 'read',
    arguments: '{"path":"b.ts"}',
  },
  { type: 'reasoning', id: 'rs_2', summary: '', encrypted_content: 'enc-2' },
  {
    type: 'function_call',
    id: 'fc_3',
    call_id: 'call_c',
    name: 'grep',
    arguments: '{"pattern":"context-loaded"}',
  },
]

export const EXPECTED_ORDER: readonly SentItem[] = INTERLEAVED_ITEMS.map((item) =>
  item.type === 'reasoning'
    ? { type: 'reasoning', id: item.id, encrypted_content: item.encrypted_content }
    : { type: 'function_call', call_id: item.call_id, name: item.name },
)

const RESPONSE = { id: 'r1', created_at: 1, model: 'gpt-5.6' }

const reasoningEvents = (
  item: Extract<OriginalItem, { type: 'reasoning' }>,
  index: number,
): unknown[] => {
  const added = {
    type: 'response.output_item.added',
    output_index: index,
    item: { type: 'reasoning', id: item.id, encrypted_content: null, summary: [] },
  }
  const done = {
    type: 'response.output_item.done',
    output_index: index,
    item: {
      type: 'reasoning',
      id: item.id,
      encrypted_content: item.encrypted_content,
      summary: item.summary === '' ? [] : [{ type: 'summary_text', text: item.summary }],
    },
  }
  if (item.summary === '') return [added, done]
  const summary = { item_id: item.id, output_index: index, summary_index: 0 }
  return [
    added,
    { type: 'response.reasoning_summary_part.added', ...summary },
    { type: 'response.reasoning_summary_text.delta', ...summary, delta: item.summary.slice(0, 5) },
    { type: 'response.reasoning_summary_text.delta', ...summary, delta: item.summary.slice(5) },
    { type: 'response.reasoning_summary_part.done', ...summary },
    done,
  ]
}

const itemEvents = (item: OriginalItem, index: number): unknown[] => {
  if (item.type === 'reasoning') return reasoningEvents(item, index)
  return [
    {
      type: 'response.output_item.added',
      output_index: index,
      item: { ...item, arguments: '', status: 'in_progress' },
    },
    {
      type: 'response.function_call_arguments.delta',
      item_id: item.id,
      output_index: index,
      delta: item.arguments,
    },
    {
      type: 'response.output_item.done',
      output_index: index,
      item: { ...item, status: 'completed' },
    },
  ]
}

export const INTERLEAVED_STREAM = sse([
  { type: 'response.created', response: RESPONSE },
  ...INTERLEAVED_ITEMS.flatMap(itemEvents),
  {
    type: 'response.completed',
    response: {
      ...RESPONSE,
      status: 'completed',
      output: [],
      usage: { input_tokens: 3, output_tokens: 40, total_tokens: 43 },
    },
  },
])

export const FOLLOW_UP_STREAM = TEXT_STREAM

const declared = (name: string): ToolDeclaration => ({
  name,
  description: `The ${name} tool`,
  effect: EToolEffect.Read,
  inputSchema: z.record(z.string(), z.unknown()),
})

export const INTERLEAVED_TOOLS = [declared('read'), declared('grep')]

const wireItemSchema = z.record(z.string(), z.unknown())

export const wireInputSchema = z.object({ input: z.array(wireItemSchema) })

export const sentItemOf = (item: Record<string, unknown>): SentItem | undefined => {
  if (item.type === 'reasoning')
    return { type: 'reasoning', id: item.id, encrypted_content: item.encrypted_content }
  if (item.type === 'function_call')
    return { type: 'function_call', call_id: item.call_id, name: item.name }
  return undefined
}
