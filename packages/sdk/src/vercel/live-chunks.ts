import type { UIMessageChunk } from 'ai'

import { appendBlock, closeBlock, openBlock, type LiveState } from './live-state'
import {
  inputForPolicy,
  redactOf,
  streamsRawToolInput,
  redactedText,
  toolChunks,
  type UiEvent,
  type UiStreamOptions,
} from './ui-chunks'
import { eventPolicyMarkOf } from '../event-policy-types'
import { FINAL_ANSWER_TOOL_NAME } from '../controls'
import { textStreamOf } from '../redact-stream'

export const handleChunk = (args: {
  state: LiveState
  item: Extract<UiEvent, { type: 'chunk' }>
  options: UiStreamOptions
  stream: ReturnType<typeof textStreamOf>
}): UIMessageChunk[] => {
  const { state, options, stream } = args
  const chunk = args.item.chunk
  const redact = redactOf(options.redact)
  if (chunk.type === 'finish')
    return options.messagePer === 'step' && chunk.usage !== undefined
      ? [{ type: 'message-metadata', messageMetadata: { usage: chunk.usage } }]
      : []
  if (chunk.type === 'error') {
    state.errored = true
    return [
      { type: 'error', errorText: redactedText({ redact, kind: 'text', text: chunk.message }) },
    ]
  }
  if (chunk.type === 'tool-input-start') {
    const callId = String(chunk.callId)
    if (chunk.name === FINAL_ANSWER_TOOL_NAME) {
      state.finish.add(callId)
      return []
    }
    state.known.set(callId, {
      name: chunk.name,
      input: state.known.get(callId)?.input,
    })
    if (!streamsRawToolInput(options.includeToolInputs)) return []
    return [
      {
        type: 'tool-input-start',
        toolCallId: callId,
        toolName: redactedText({ redact, kind: 'text', text: chunk.name }),
        dynamic: true,
      },
    ]
  }
  if ('callId' in chunk && state.finish.has(String(chunk.callId))) return []
  if (chunk.type === 'tool-input-delta') {
    if (!streamsRawToolInput(options.includeToolInputs)) return []
    const text = stream.push({
      key: `input:${String(chunk.callId)}`,
      kind: 'tool-input',
      text: chunk.text,
      toolName: state.known.get(String(chunk.callId))?.name,
    })
    return text === ''
      ? []
      : [{ type: 'tool-input-delta', toolCallId: String(chunk.callId), inputTextDelta: text }]
  }
  if (chunk.type === 'tool-input-end') {
    if (!streamsRawToolInput(options.includeToolInputs)) return []
    const held = stream.flush(`input:${String(chunk.callId)}`)
    return held === ''
      ? []
      : [
          {
            type: 'tool-input-delta',
            toolCallId: String(chunk.callId),
            inputTextDelta: held,
          },
        ]
  }
  if (chunk.type === 'tool-call') {
    const callId = String(chunk.callId)
    if (chunk.name === FINAL_ANSWER_TOOL_NAME) {
      state.finish.add(callId)
      return []
    }
    state.calls.add(callId)
    state.opened.add(callId)
    state.known.set(callId, { name: chunk.name, input: chunk.input })
    return toolChunks({
      callId,
      toolName: chunk.name,
      input: inputForPolicy({
        policy: options.includeToolInputs,
        callId,
        toolName: chunk.name,
        input: chunk.input,
        mark: eventPolicyMarkOf(args.item)?.input,
      }),
      state: 'input-available',
      redact,
    })
  }
  if (
    chunk.type === 'reasoning-start' ||
    chunk.type === 'reasoning-delta' ||
    chunk.type === 'reasoning-end'
  ) {
    if (options.includeReasoning !== true) return []
  }
  const kind = chunk.type.startsWith('reasoning') ? 'reasoning' : 'text'
  if (chunk.type === 'text-end' || chunk.type === 'reasoning-end') {
    const id = state.block?.id ?? chunk.id
    const held = stream.flush(`${kind}:${id}`)
    appendBlock(state, kind, held)
    const delta: UIMessageChunk[] =
      held === ''
        ? []
        : [
            {
              type: kind === 'text' ? 'text-delta' : 'reasoning-delta',
              id,
              delta: held,
            },
          ]
    return [...delta, ...closeBlock(state)]
  }
  if (chunk.type === 'text-start' || chunk.type === 'reasoning-start') return openBlock(state, kind)
  const chunks = openBlock(state, kind)
  const id = state.block?.id ?? ''
  const text = stream.push({ key: `${kind}:${id}`, kind, text: chunk.text })
  appendBlock(state, kind, text)
  return text === ''
    ? chunks
    : [...chunks, { type: kind === 'text' ? 'text-delta' : 'reasoning-delta', id, delta: text }]
}
