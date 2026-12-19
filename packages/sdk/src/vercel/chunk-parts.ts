import type { LanguageModelV4StreamPart } from '@ai-sdk/provider'
import type { CallId, Chunk } from '@dltech/atlas-core'

/** A model chunk's tool call id, as the AI SDK expects it. */
export const idOf = (callId: CallId | string): string => String(callId)

/** A text or reasoning chunk as an AI SDK language-model stream part. */
export const partOfChunk = (chunk: Chunk): LanguageModelV4StreamPart | undefined => {
  if (chunk.type === 'text-start') return { type: 'text-start', id: chunk.id }
  if (chunk.type === 'text-delta') return { type: 'text-delta', id: chunk.id, delta: chunk.text }
  if (chunk.type === 'text-end') return { type: 'text-end', id: chunk.id }
  if (chunk.type === 'reasoning-start') return { type: 'reasoning-start', id: chunk.id }
  if (chunk.type === 'reasoning-delta')
    return { type: 'reasoning-delta', id: chunk.id, delta: chunk.text }
  if (chunk.type === 'reasoning-end') return { type: 'reasoning-end', id: chunk.id }
  if (chunk.type === 'tool-input-start')
    return {
      type: 'tool-input-start',
      id: idOf(chunk.callId),
      toolName: chunk.name,
      providerExecuted: true,
      dynamic: true,
    }
  if (chunk.type === 'tool-input-delta')
    return { type: 'tool-input-delta', id: idOf(chunk.callId), delta: chunk.text }
  if (chunk.type === 'tool-input-end') return { type: 'tool-input-end', id: idOf(chunk.callId) }
  return undefined
}

/** A complete tool call as the AI SDK expects it. */
export const callOfChunk = (chunk: Chunk): LanguageModelV4StreamPart | undefined => {
  if (chunk.type !== 'tool-call') return undefined
  return {
    type: 'tool-call',
    toolCallId: idOf(chunk.callId),
    toolName: chunk.name,
    input: JSON.stringify(chunk.input ?? {}),
    providerExecuted: true,
    dynamic: true,
  }
}
