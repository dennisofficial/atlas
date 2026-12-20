import { createUIMessageStreamResponse } from 'ai'
import type { UIMessageChunk } from 'ai'

import { projectChat, type ChatEntry } from './chat-projection'
import { liveStream } from './live-stream'
import { sseResponseOf } from './sse'
import {
  messageChunks,
  policyUserMessageChunkOf,
  redactOf,
  rowsOf,
  statusOfRows,
  type UiStreamOptions,
  type UiStreamSource,
} from './ui-chunks'
import { redactedUserMessageOf, userMessageChunkOf } from './user-messages'
import type { Redact } from '../redact'

export type { UiEvent, UiStreamOptions, UiStreamSource } from './ui-chunks'
export type { StreamedUserMessage, UserMessagePart } from './user-messages'

const chunksOfEntries = (args: {
  entries: readonly ChatEntry[]
  options: UiStreamOptions
  redact: Redact
}): UIMessageChunk[] => {
  const chunks: UIMessageChunk[] = []
  let held: UIMessageChunk[] = []
  for (const entry of args.entries) {
    if (entry.kind === 'assistant') {
      chunks.push(...messageChunks({ message: entry.message, redact: args.redact, leading: held }))
      held = []
      continue
    }
    const message = redactedUserMessageOf({ message: entry.message, redact: args.redact })
    const chunk =
      entry.mark === undefined
        ? userMessageChunkOf({ policy: args.options.includeUserMessages, message })
        : policyUserMessageChunkOf(entry.mark)
    if (chunk !== undefined) held.push(chunk)
  }
  return [...chunks, ...held]
}

/**
 * Turn live, stored or remote agent events into AI SDK UI message chunks. Pass stored thread rows as
 * an array to replay a thread; pass `agent.events()` or a remote event iterable to follow a run.
 */
export const toUIMessageStream = (
  events: UiStreamSource,
  options: UiStreamOptions = {},
): ReadableStream<UIMessageChunk> => {
  if (!Array.isArray(events)) return liveStream(events, options)
  const rows = rowsOf(events)
  const redact = redactOf(options.redact)
  const status = options.status ?? statusOfRows(rows)
  const { entries } = projectChat({ rows, status, options })
  const chunks = chunksOfEntries({ entries, options, redact })
  return new ReadableStream<UIMessageChunk>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk)
      controller.enqueue({ type: 'finish' })
      controller.close()
    },
  })
}

/** The same stream as a ready `Response`, with the AI SDK's UI message stream headers. */
export const uiMessageStreamResponse = (
  events: UiStreamSource,
  options: UiStreamOptions = {},
): Response => {
  const stream = toUIMessageStream(events, options)
  const id = options.sseId
  if (id === undefined) return createUIMessageStreamResponse({ stream })
  return sseResponseOf({ stream, id })
}

export type LiveEventsOptions = {
  /** How many turns to follow. Defaults to one, which suits one HTTP request. */
  turns?: number | undefined
}

/**
 * The agent's live events, ending when the current turn ends. Feed it to `toUIMessageStream`, which
 * otherwise waits on `agent.events()` forever.
 */
export const liveEvents = async function* (
  agent: { events(): AsyncIterable<{ type: string }> },
  options: LiveEventsOptions = {},
): AsyncGenerator<{ type: string }> {
  const turns = options.turns ?? 1
  let ended = 0
  for await (const event of agent.events()) {
    yield event
    if (event.type !== 'turn-end') continue
    ended += 1
    if (ended >= turns) return
  }
}
