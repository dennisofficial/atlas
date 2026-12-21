import { readUIMessageStream, UI_MESSAGE_STREAM_HEADERS } from 'ai'
import type { UIMessage, UIMessageChunk } from 'ai'

import { SdkInputError } from '../errors'
import { advanceMessageIdentity, startOfStream, type MessageIdentity } from '../message-identity'
import { logPrefixStream } from './live-stream'
import type { UiStreamOptions } from './ui-stream'

/** The events of one stream in log order, such as `eventSource({ stored, live })`. */
export type ResumableUiSource = AsyncIterable<{ type: string }>

const OPENING_MESSAGE_ID = 'atlas-stream-start'

export type ResumableUiStreamOptions = UiStreamOptions & {
  /** The resume point the page sent back: the stream starts again at the message that began there. */
  resumeFrom?: number | undefined
}

/** One UI message chunk and the position of the message it belongs to, which is also its SSE `id:`. */
export type ResumableUiChunk = { chunk: UIMessageChunk; resumeFrom: number }

/** The messages a reload draws, and the resume point its page sends back. */
export type ResumePoint = { messages: UIMessage[]; resumeFrom: number }

const positionOf = (value: string | null): number => {
  if (value === null || value.trim() === '') return 0
  const position = Number(value)
  return Number.isSafeInteger(position) && position >= 0 ? position : 0
}

/**
 * The resume point a request asks for: the `Last-Event-ID` header, else the `resumeFrom` query
 * parameter. A missing or malformed value gives `0`, which replays the whole stream.
 */
export const resumeFromOf = (request: Request): number =>
  positionOf(
    request.headers.get('last-event-id') ?? new URL(request.url).searchParams.get('resumeFrom'),
  )

const resumeFromOption = (resumeFrom: number | undefined): number => {
  if (resumeFrom === undefined) return 0
  if (!Number.isSafeInteger(resumeFrom) || resumeFrom < 0)
    throw new SdkInputError(
      `resumeFrom must be a non-negative chunk position, and this is ${String(resumeFrom)}`,
    )
  return resumeFrom
}

const prefixStableChunks = (args: {
  events: ResumableUiSource
  options: UiStreamOptions
}): ReadableStream<UIMessageChunk> => {
  if (Array.isArray(args.events))
    throw new SdkInputError(
      'a resumable stream needs the event log as an async iterable, such as eventSource({ stored, live }); an array of thread rows is not resumable',
    )
  let opened = false
  return logPrefixStream(args.events, args.options).pipeThrough(
    new TransformStream<UIMessageChunk, UIMessageChunk>({
      transform(chunk, controller) {
        if (!opened && (chunk.type !== 'start' || chunk.messageId === undefined))
          controller.enqueue({ type: 'start', messageId: OPENING_MESSAGE_ID })
        opened = true
        controller.enqueue(
          chunk.type === 'error'
            ? { type: 'message-metadata', messageMetadata: { error: chunk.errorText } }
            : chunk,
        )
      },
    }),
  )
}

const numberedChunks = (args: {
  source: ReadableStream<UIMessageChunk>
  resumeFrom: number
}): ReadableStream<ResumableUiChunk> => {
  let identity: MessageIdentity = startOfStream()
  let position = -1
  return args.source.pipeThrough(
    new TransformStream<UIMessageChunk, ResumableUiChunk>({
      transform(chunk, controller) {
        position += 1
        identity = advanceMessageIdentity({ identity, chunk, position })
        if (position < args.resumeFrom) return
        controller.enqueue({ chunk, resumeFrom: identity.resumeFrom })
      },
    }),
  )
}

/**
 * Turn a whole event log into AI SDK UI chunks that each carry the position where their message
 * began. A reconnect passes that position back as `resumeFrom` and gets the message again from its
 * start, which is the replay `useChat` and `readUIMessageStream` already understand.
 */
export const resumableUIMessageStream = (
  events: ResumableUiSource,
  options: ResumableUiStreamOptions = {},
): ReadableStream<ResumableUiChunk> => {
  const resumeFrom = resumeFromOption(options.resumeFrom)
  return numberedChunks({ source: prefixStableChunks({ events, options }), resumeFrom })
}

const encodedFrames = (stream: ReadableStream<ResumableUiChunk>): ReadableStream<Uint8Array> => {
  const encoder = new TextEncoder()
  return stream.pipeThrough(
    new TransformStream<ResumableUiChunk, Uint8Array>({
      transform(entry, controller) {
        const data = JSON.stringify(entry.chunk)
        controller.enqueue(encoder.encode(`id: ${entry.resumeFrom}\ndata: ${data}\n\n`))
      },
      flush(controller) {
        controller.enqueue(encoder.encode('data: [DONE]\n\n'))
      },
    }),
  )
}

/** The resumable stream as a ready `Response`, one `id:` frame per chunk and a final `[DONE]`. */
export const resumableUIMessageStreamResponse = (
  events: ResumableUiSource,
  options: ResumableUiStreamOptions = {},
): Response =>
  new Response(encodedFrames(resumableUIMessageStream(events, options)), {
    headers: UI_MESSAGE_STREAM_HEADERS,
  })

const messagesOfChunks = async (chunks: readonly UIMessageChunk[]): Promise<UIMessage[]> => {
  const stream = new ReadableStream<UIMessageChunk>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk)
      controller.close()
    },
  })
  const messages: UIMessage[] = []
  for await (const message of readUIMessageStream({ stream })) {
    const last = messages.at(-1)
    if (last?.id === message.id) messages[messages.length - 1] = message
    else messages.push(message)
  }
  return messages
}

const readChunks = async (
  source: ReadableStream<UIMessageChunk>,
): Promise<{ chunks: UIMessageChunk[]; identity: MessageIdentity }> => {
  const chunks: UIMessageChunk[] = []
  let identity = startOfStream()
  let position = -1
  const reader = source.getReader()
  for (;;) {
    const next = await reader.read()
    if (next.done === true) return { chunks, identity }
    position += 1
    identity = advanceMessageIdentity({ identity, chunk: next.value, position })
    chunks.push(next.value)
  }
}

/**
 * Read a finite log to its end and return the messages a reload draws, plus the start of the last
 * one: the page shows `messages` and reconnects with `resumeFrom`, which replaces that last message.
 */
export const resumePointOf = async (
  events: ResumableUiSource,
  options: UiStreamOptions = {},
): Promise<ResumePoint> => {
  const { chunks, identity } = await readChunks(prefixStableChunks({ events, options }))
  return { messages: await messagesOfChunks(chunks), resumeFrom: identity.resumeFrom }
}
