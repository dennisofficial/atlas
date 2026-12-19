import type { UIMessageChunk } from 'ai'

import { handleRow } from './live-rows'
import {
  closeBlock,
  closeMessage,
  emptyState,
  openBlock,
  startMessage,
  type LiveState,
} from './live-state'
import {
  redactOf,
  redactedText,
  rowOf,
  toolChunks,
  type UiEvent,
  type UiStreamOptions,
} from './ui-chunks'

const asItem = (item: { type: string }): UiEvent => item as unknown as UiEvent

const runIdOf = (item: { type: string }): string | undefined => {
  const event = asItem(item)
  if (event.type === 'step-start' || event.type === 'chunk' || event.type === 'step-end')
    return event.key.runId
  if ('runId' in event && typeof event.runId === 'string') return event.runId
  return undefined
}

const handleChunk = (args: {
  state: LiveState
  item: Extract<UiEvent, { type: 'chunk' }>
  options: UiStreamOptions
}): UIMessageChunk[] => {
  const { state, options } = args
  const chunk = args.item.chunk
  const redact = redactOf(options.redact)
  if (chunk.type === 'finish') return []
  if (chunk.type === 'error')
    return [
      { type: 'error', errorText: redactedText({ redact, kind: 'text', text: chunk.message }) },
    ]
  if (chunk.type === 'tool-input-start') {
    state.known.set(String(chunk.callId), {
      name: chunk.name,
      input: state.known.get(String(chunk.callId))?.input,
    })
    return [
      {
        type: 'tool-input-start',
        toolCallId: String(chunk.callId),
        toolName: chunk.name,
        dynamic: true,
      },
    ]
  }
  if (chunk.type === 'tool-input-delta' || chunk.type === 'tool-input-end') return []
  if (chunk.type === 'tool-call') {
    const callId = String(chunk.callId)
    state.calls.add(callId)
    state.known.set(callId, { name: chunk.name, input: chunk.input })
    return toolChunks({
      callId,
      toolName: chunk.name,
      input: options.includeToolInputs === true ? chunk.input : undefined,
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
  if (chunk.type === 'text-end' || chunk.type === 'reasoning-end') return closeBlock(state)
  if (chunk.type === 'text-start' || chunk.type === 'reasoning-start') return openBlock(state, kind)
  const chunks = openBlock(state, kind)
  const id = state.block?.id ?? ''
  const text = redactedText({ redact, kind, text: chunk.text })
  state.streamed.set(kind, (state.streamed.get(kind) ?? '') + text)
  return [...chunks, { type: kind === 'text' ? 'text-delta' : 'reasoning-delta', id, delta: text }]
}

const handle = (args: {
  state: LiveState
  item: { type: string }
  options: UiStreamOptions
}): UIMessageChunk[] => {
  const item = asItem(args.item)
  const row = rowOf(item)
  if (row !== undefined) return handleRow({ state: args.state, row, options: args.options })
  if (item.type === 'turn-end') return closeMessage(args.state)
  if (item.type !== 'chunk') return []
  const runId = runIdOf(item)
  const started = runId === undefined ? [] : startMessage(args.state, runId)
  return [...started, ...handleChunk({ state: args.state, item, options: args.options })]
}

const iteratorOf = (
  events: AsyncIterable<{ type: string }> | Iterable<{ type: string }>,
): AsyncIterator<{ type: string }> => {
  if (Symbol.asyncIterator in events)
    return (events as AsyncIterable<{ type: string }>)[Symbol.asyncIterator]()
  const iterator = (events as Iterable<{ type: string }>)[Symbol.iterator]()
  return {
    next: async () => iterator.next(),
    return: async () => iterator.return?.() ?? { done: true, value: undefined },
  }
}

/** Map a live event iterable to UI message chunks, ending when the iterable ends. */
export const liveStream = (
  events: AsyncIterable<{ type: string }> | Iterable<{ type: string }>,
  options: UiStreamOptions,
): ReadableStream<UIMessageChunk> => {
  const state = emptyState()
  const iterator = iteratorOf(events)
  let cancelled = false
  return new ReadableStream<UIMessageChunk>({
    async start(controller) {
      const emit = (chunks: readonly UIMessageChunk[]): void => {
        for (const chunk of chunks) controller.enqueue(chunk)
      }
      try {
        while (!cancelled) {
          const next = await iterator.next()
          if (next.done === true) break
          emit(handle({ state, item: next.value, options }))
        }
        emit(closeMessage(state))
        controller.close()
      } catch (error) {
        controller.error(error)
      }
    },
    async cancel() {
      cancelled = true
      await iterator.return?.()
    },
  })
}
