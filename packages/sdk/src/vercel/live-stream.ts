import type { UIMessageChunk } from 'ai'

import { handleRow, runIdOfRow } from './live-rows'
import {
  appendBlock,
  closeBlock,
  closeMessage,
  emptyState,
  openBlock,
  startMessage,
  type LiveState,
} from './live-state'
import {
  inputForPolicy,
  redactOf,
  streamsRawToolInput,
  redactedText,
  rowOf,
  toolChunks,
  type UiEvent,
  type UiStreamOptions,
} from './ui-chunks'
import { noticeChunkOf } from './stream-notice'
import { withSseCursor } from './sse'
import { eventPolicyMarkOf } from '../event-policy-types'
import { FINAL_ANSWER_TOOL_NAME } from '../controls'
import { textStreamOf } from '../redact-stream'

const asItem = (item: { type: string }): UiEvent => item as unknown as UiEvent

const FAILED_TURN_TEXT = 'The turn failed.'

const ASSISTANT_ROWS = new Set([
  'assistant-said',
  'tool-called',
  'tool-result',
  'tool-denied',
  'approval-requested',
])

type OutcomeRead = { status: string; runId?: string | undefined; message?: string | undefined }

const outcomeOf = (item: { type: string }): OutcomeRead | undefined => {
  const outcome = (item as { outcome?: Record<string, unknown> }).outcome
  if (outcome === undefined || typeof outcome.status !== 'string') return undefined
  return {
    status: outcome.status,
    ...(typeof outcome.runId === 'string' ? { runId: outcome.runId } : {}),
    ...(typeof outcome.message === 'string' ? { message: outcome.message } : {}),
  }
}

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
  stream: ReturnType<typeof textStreamOf>
}): UIMessageChunk[] => {
  const { state, options, stream } = args
  const chunk = args.item.chunk
  const redact = redactOf(options.redact)
  if (chunk.type === 'finish') return []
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
  if (chunk.type === 'text-start' || chunk.type === 'reasoning-start') {
    const chunks = openBlock(state, kind)
    return chunks
  }
  const chunks = openBlock(state, kind)
  const id = state.block?.id ?? ''
  const text = stream.push({ key: `${kind}:${id}`, kind, text: chunk.text })
  appendBlock(state, kind, text)
  return text === ''
    ? chunks
    : [...chunks, { type: kind === 'text' ? 'text-delta' : 'reasoning-delta', id, delta: text }]
}

const handle = (args: {
  state: LiveState
  item: { type: string }
  options: UiStreamOptions
  stream: ReturnType<typeof textStreamOf>
}): UIMessageChunk[] => {
  const item = asItem(args.item)
  const notice = noticeChunkOf({ item, redact: redactOf(args.options.redact) })
  if (notice.length > 0) return notice
  const row = rowOf(item)
  if (row?.type === 'run-failed') args.state.failure = row.failure.message
  if (row !== undefined) {
    const started =
      ASSISTANT_ROWS.has(row.type) &&
      !(row.type === 'assistant-said' && row.placeholder !== undefined)
        ? startMessage(args.state, runIdOfRow(row))
        : []
    return [...started, ...handleRow({ state: args.state, row, options: args.options })]
  }
  if (item.type === 'turn-end') {
    const block = args.state.block
    const held = block === undefined ? '' : args.stream.flush(`${block.kind}:${block.id}`)
    if (block !== undefined) appendBlock(args.state, block.kind, held)
    const delta: UIMessageChunk[] =
      held === '' || block === undefined
        ? []
        : [
            {
              type: block.kind === 'text' ? 'text-delta' : 'reasoning-delta',
              id: block.id,
              delta: held,
            },
          ]
    const outcome = outcomeOf(args.item)
    const failed = outcome?.status === 'failed'
    const started = failed ? startMessage(args.state, outcome?.runId ?? 'atlas') : []
    const error: UIMessageChunk[] =
      !failed || args.state.errored
        ? []
        : [
            {
              type: 'error',
              errorText: redactedText({
                redact: redactOf(args.options.redact),
                kind: 'text',
                text: args.state.failure ?? outcome?.message ?? FAILED_TURN_TEXT,
              }),
            },
          ]
    const chunks = [
      ...delta,
      ...started,
      ...error,
      ...closeMessage(args.state),
      ...args.state.pending.splice(0),
    ]
    args.state.errored = false
    args.state.failure = undefined
    return chunks
  }
  if (item.type !== 'chunk') return []
  const runId = runIdOf(item)
  const started = runId === undefined ? [] : startMessage(args.state, runId)
  return [
    ...started,
    ...handleChunk({ state: args.state, item, options: args.options, stream: args.stream }),
  ]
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
  const stream = textStreamOf(options.redact)
  const iterator = iteratorOf(events)
  let cancelled = false
  return new ReadableStream<UIMessageChunk>({
    async start(controller) {
      let acknowledged = options.sseId?.()
      const emit = (chunks: readonly UIMessageChunk[], cursor: number | undefined): void => {
        const last = chunks.length - 1
        const baseline = acknowledged ?? (cursor === undefined ? undefined : 0)
        for (const [index, chunk] of chunks.entries())
          controller.enqueue(withSseCursor(chunk, index === last ? (cursor ?? baseline) : baseline))
        if (cursor !== undefined && chunks.length > 0) acknowledged = cursor
      }
      try {
        while (!cancelled) {
          const next = await iterator.next()
          if (next.done === true) break
          const cursor = options.sseId?.()
          emit(handle({ state, item: next.value, options, stream }), cursor)
        }
        emit(handle({ state, item: { type: 'turn-end' }, options, stream }), options.sseId?.())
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
