import { z } from 'zod'

import { EToolEffect, type ToolDeclaration } from '@dltech/atlas-core'

import { sse } from './provider-fixtures'

export type OriginalBlock =
  | { type: 'thinking'; thinking: string; signature: string }
  | { type: 'redacted_thinking'; data: string }
  | { type: 'text'; text: string }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }

export const INTERLEAVED_BLOCKS: readonly OriginalBlock[] = [
  { type: 'thinking', thinking: 'Read both files first.\n\n', signature: 'sig-0' },
  { type: 'tool_use', id: 'toolu_a', name: 'read', input: { path: 'a.ts' } },
  { type: 'tool_use', id: 'toolu_b', name: 'read', input: { path: 'b.ts' } },
  { type: 'thinking', thinking: 'The reads look empty; grep instead.\n\n', signature: 'sig-3' },
  { type: 'tool_use', id: 'toolu_c', name: 'grep', input: { pattern: 'context-loaded' } },
  { type: 'redacted_thinking', data: 'redacted-5' },
  { type: 'text', text: 'Retrying one at a time.' },
  { type: 'thinking', thinking: 'One more read.\n\n', signature: 'sig-7' },
  { type: 'tool_use', id: 'toolu_d', name: 'read', input: { path: 'c.ts' } },
]

const blockEvents = (block: OriginalBlock, index: number): unknown[] => {
  const stop = { type: 'content_block_stop', index }
  if (block.type === 'thinking') {
    return [
      { type: 'content_block_start', index, content_block: { type: 'thinking', thinking: '' } },
      {
        type: 'content_block_delta',
        index,
        delta: { type: 'thinking_delta', thinking: block.thinking.slice(0, 5) },
      },
      {
        type: 'content_block_delta',
        index,
        delta: { type: 'thinking_delta', thinking: block.thinking.slice(5) },
      },
      {
        type: 'content_block_delta',
        index,
        delta: { type: 'signature_delta', signature: block.signature },
      },
      stop,
    ]
  }
  if (block.type === 'redacted_thinking') {
    return [{ type: 'content_block_start', index, content_block: block }, stop]
  }
  if (block.type === 'text') {
    return [
      { type: 'content_block_start', index, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index, delta: { type: 'text_delta', text: block.text } },
      stop,
    ]
  }
  return [
    { type: 'content_block_start', index, content_block: { ...block, input: {} } },
    {
      type: 'content_block_delta',
      index,
      delta: { type: 'input_json_delta', partial_json: JSON.stringify(block.input) },
    },
    stop,
  ]
}

export const INTERLEAVED_STREAM = sse([
  {
    type: 'message_start',
    message: { id: 'm1', model: 'claude-opus-5-5', usage: { input_tokens: 3, output_tokens: 0 } },
  },
  ...INTERLEAVED_BLOCKS.flatMap(blockEvents),
  { type: 'message_delta', delta: { stop_reason: 'tool_use' }, usage: { output_tokens: 40 } },
  { type: 'message_stop' },
])

export const FOLLOW_UP_STREAM = sse([
  {
    type: 'message_start',
    message: { id: 'm2', model: 'claude-opus-5-5', usage: { input_tokens: 3, output_tokens: 0 } },
  },
  { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
  { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'done' } },
  { type: 'content_block_stop', index: 0 },
  { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 1 } },
  { type: 'message_stop' },
])

const declared = (name: string): ToolDeclaration => ({
  name,
  description: `The ${name} tool`,
  effect: EToolEffect.Read,
  inputSchema: z.record(z.string(), z.unknown()),
})

export const INTERLEAVED_TOOLS = [declared('read'), declared('grep')]

export const sentBlockOf = (block: Record<string, unknown>): OriginalBlock | undefined => {
  if (block.type === 'thinking')
    return {
      type: 'thinking',
      thinking: String(block.thinking),
      signature: String(block.signature),
    }
  if (block.type === 'redacted_thinking')
    return { type: 'redacted_thinking', data: String(block.data) }
  if (block.type === 'text') return { type: 'text', text: String(block.text) }
  if (block.type !== 'tool_use') return undefined
  return {
    type: 'tool_use',
    id: String(block.id),
    name: String(block.name),
    input: z.record(z.string(), z.unknown()).parse(block.input),
  }
}
