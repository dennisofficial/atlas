import {
  type ReasoningUIPart,
  type TextUIPart,
  type UIDataTypes,
  type UIMessage,
  type UIMessageChunk,
  type UIMessagePart,
  type UITools,
} from 'ai'

import { SdkInputError } from '../errors'
import { handleToolChunk } from './message-fold-tools'
import {
  blankState,
  type ActiveReasoning,
  type ActiveText,
  type DataPart,
  type FoldState,
} from './message-fold-state'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  !(value instanceof Date) &&
  !(value instanceof RegExp)

const mergedMetadata = (base: unknown, overrides: unknown): unknown => {
  if (base === undefined) return overrides
  if (overrides === undefined) return base
  if (!isRecord(base) || !isRecord(overrides)) return overrides
  const result: Record<string, unknown> = { ...base }
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) continue
    result[key] = isRecord(value) && isRecord(base[key]) ? mergedMetadata(base[key], value) : value
  }
  return result
}

const settleText = (active: ActiveText | ActiveReasoning | undefined): void => {
  if (active !== undefined) active.part.text = active.deltas.join('')
}

const textOf = (state: FoldState, id: string): ActiveText => {
  const active = state.text.get(id)
  if (active === undefined)
    throw new SdkInputError(
      `a UI chunk continues the text part "${id}", and no "text-start" chunk opened it first`,
    )
  return active
}

const reasoningOf = (state: FoldState, id: string): ActiveReasoning => {
  const active = state.reasoning.get(id)
  if (active === undefined)
    throw new SdkInputError(
      `a UI chunk continues the reasoning part "${id}", and no "reasoning-start" chunk opened it first`,
    )
  return active
}

const dataChunkOf = (chunk: UIMessageChunk): DataPart | undefined =>
  chunk.type.startsWith('data-') ? (chunk as unknown as DataPart) : undefined

const handleMetadata = (state: FoldState, chunk: UIMessageChunk): boolean => {
  if (chunk.type === 'start') {
    if (chunk.messageId !== undefined) state.id = chunk.messageId
    if (chunk.messageMetadata != null)
      state.metadata = mergedMetadata(state.metadata, chunk.messageMetadata)
    if (chunk.messageId !== undefined || chunk.messageMetadata != null) state.written = true
    return true
  }
  if (chunk.type === 'finish' || chunk.type === 'message-metadata') {
    if (chunk.messageMetadata != null) {
      state.metadata = mergedMetadata(state.metadata, chunk.messageMetadata)
      state.written = true
    }
    return true
  }
  return chunk.type === 'error'
}

const handleText = (state: FoldState, chunk: UIMessageChunk): boolean => {
  if (chunk.type === 'text-start') {
    settleText(state.text.get(chunk.id))
    const part: TextUIPart = { type: 'text', text: '', state: 'streaming' }
    state.text.set(chunk.id, { part, deltas: [] })
    state.parts.push(part)
    state.written = true
    return true
  }
  if (chunk.type !== 'text-delta' && chunk.type !== 'text-end') return false
  const active = textOf(state, chunk.id)
  if (chunk.type === 'text-delta') {
    active.deltas.push(chunk.delta)
    state.written = true
    return true
  }
  active.part.text = active.deltas.join('')
  active.part.state = 'done'
  if (chunk.citations !== undefined) active.part.citations = chunk.citations
  state.text.delete(chunk.id)
  state.written = true
  return true
}

const handleReasoning = (state: FoldState, chunk: UIMessageChunk): boolean => {
  if (chunk.type === 'reasoning-start') {
    settleText(state.reasoning.get(chunk.id))
    const part: ReasoningUIPart = { type: 'reasoning', id: chunk.id, text: '', state: 'streaming' }
    state.reasoning.set(chunk.id, { part, deltas: [] })
    state.parts.push(part)
    state.written = true
    return true
  }
  if (chunk.type !== 'reasoning-delta' && chunk.type !== 'reasoning-end') return false
  const active = reasoningOf(state, chunk.id)
  if (chunk.type === 'reasoning-delta') {
    active.deltas.push(chunk.delta)
    state.written = true
    return true
  }
  active.part.text = active.deltas.join('')
  active.part.state = 'done'
  state.reasoning.delete(chunk.id)
  state.written = true
  return true
}

const handleData = (state: FoldState, chunk: UIMessageChunk): boolean => {
  const data = dataChunkOf(chunk)
  if (data === undefined) return false
  if ((chunk as { transient?: boolean }).transient === true) return true
  const existing =
    data.id === undefined
      ? undefined
      : state.parts.find((part): part is DataPart => part.type === data.type && part.id === data.id)
  if (existing === undefined) state.parts.push(data)
  else existing.data = data.data
  state.written = true
  return true
}

const applyChunk = async (state: FoldState, chunk: UIMessageChunk): Promise<void> => {
  if (handleMetadata(state, chunk)) return
  if (handleText(state, chunk)) return
  if (handleReasoning(state, chunk)) return
  if (await handleToolChunk(state, chunk)) return
  if (handleData(state, chunk)) return
  throw new SdkInputError(
    `the UI chunk "${chunk.type}" has no message part, and projection cannot fold it`,
  )
}

/**
 * The AI SDK types a tool part while it awaits approval as `approved?: never`, and keeps that same
 * object after the call is denied, so its own reader returns a part its type forbids. The fold
 * keeps that shape too, which is the one reason these parts leave through an assertion.
 */
const messageOf = (state: FoldState): UIMessage => ({
  id: state.id,
  role: 'assistant',
  parts: state.parts as unknown as UIMessagePart<UIDataTypes, UITools>[],
  ...(state.metadata === undefined ? {} : { metadata: state.metadata }),
})

const flush = (messages: UIMessage[], state: FoldState): void => {
  for (const active of state.text.values()) settleText(active)
  for (const active of state.reasoning.values()) settleText(active)
  if (!state.written) return
  const message = messageOf(state)
  if (messages.at(-1)?.id === message.id) messages[messages.length - 1] = message
  else messages.push(message)
}

/**
 * Fold UI chunks into the messages they draw in one pass: each part is built once and text is
 * joined at the end, so the work is proportional to the parts. `readUIMessageStream` clones the
 * whole message for every chunk, so one message of thousands of parts takes minutes; both produce
 * the same messages, and `message-fold.spec.ts` holds the comparison.
 */
export const messagesOfFoldedChunks = async (
  chunks: Iterable<UIMessageChunk>,
): Promise<UIMessage[]> => {
  const messages: UIMessage[] = []
  let state = blankState('')
  for (const chunk of chunks) {
    if (chunk.type === 'start' && chunk.messageId !== undefined && chunk.messageId !== state.id) {
      flush(messages, state)
      state = blankState(chunk.messageId)
    }
    await applyChunk(state, chunk)
  }
  flush(messages, state)
  return messages
}
