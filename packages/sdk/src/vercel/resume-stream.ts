import { readUIMessageStream, UI_MESSAGE_STREAM_HEADERS } from 'ai'
import type { UIMessage, UIMessageChunk } from 'ai'

import { SdkInputError } from '../errors'
import { iteratorOf } from './event-iterator'
import { projectorOf, type ProjectedChunk, type ProjectionAnchor } from './projector'
import {
  parseResumeToken,
  projectionFingerprintOf,
  resumeTokenOf,
  type ResumeToken,
} from './resume-token'
import { rowHashOf } from './row-hash'
import type { UiStreamOptions } from './ui-chunks'

export type { ResumeToken } from './resume-token'

/** The events of one stream in log order, such as `eventSource({ stored, live })`. */
export type ResumableUiSource = AsyncIterable<{ type: string }>

export type ResumableUiStreamOptions = UiStreamOptions & {
  /** The resume token the page sent back: the stream starts again at the message that began there. */
  resumeFrom?: ResumeToken | undefined
  /** A string that changes when the consumer's own `redact` or option functions change. */
  projectionKey?: string | undefined
}

/** One UI message chunk and the token of the message it belongs to, which is also its SSE `id:`. */
export type ResumableUiChunk = { chunk: UIMessageChunk; resumeFrom: ResumeToken }

/** The messages a reload draws, and the resume token its page sends back. */
export type ResumePoint = { messages: UIMessage[]; resumeFrom: ResumeToken }

/** The token a request asks for: the `Last-Event-ID` header, else the `resumeFrom` query parameter. */
export const resumeFromOf = (request: Request): ResumeToken | undefined => {
  const value =
    request.headers.get('last-event-id') ?? new URL(request.url).searchParams.get('resumeFrom')
  return value === null || value.trim() === '' ? undefined : value
}

const cursorOf = (item: { type: string }): number | undefined => {
  const seq = (item as { seq?: unknown }).seq
  return typeof seq === 'number' && Number.isSafeInteger(seq) && seq >= 0 ? seq : undefined
}

const tokenOfEntry = (args: { entry: ProjectedChunk; fingerprint: string }): ResumeToken =>
  resumeTokenOf({
    position: args.entry.anchor.position,
    rowCursor: args.entry.anchor.rowCursor,
    anchorHash: args.entry.anchor.rowHash,
    fingerprint: args.fingerprint,
  })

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

const checkedResume = (args: {
  resumeFrom: ResumeToken | undefined
  fingerprint: string
}): ProjectionAnchor | undefined => {
  const parsed = parseResumeToken(args.resumeFrom)
  if (parsed === undefined || parsed.fingerprint !== args.fingerprint) return undefined
  if (parsed.position === 0 && parsed.rowCursor === 0) return undefined
  return { position: parsed.position, rowCursor: parsed.rowCursor, rowHash: parsed.anchorHash }
}

/**
 * Turn a whole event log into AI SDK UI chunks that each carry the token of the message they belong
 * to. A reconnect passes that token back and gets the message again from its start, which is the
 * replay `useChat` and `readUIMessageStream` already understand.
 */
export const resumableUIMessageStream = (
  events: ResumableUiSource,
  options: ResumableUiStreamOptions = {},
): ReadableStream<ResumableUiChunk> => {
  if (Array.isArray(events))
    throw new SdkInputError(
      'a resumable stream needs the event log as an async iterable, such as eventSource({ stored, live }); an array of thread rows is not resumable',
    )
  const fingerprint = projectionFingerprintOf({
    options,
    projectionKey: options.projectionKey,
  })
  const from = checkedResume({ resumeFrom: options.resumeFrom, fingerprint })
  const projector = projectorOf({ options, metadataErrors: true })
  const iterator = iteratorOf(events)
  let cancelled = false
  return new ReadableStream<ResumableUiChunk>({
    async start(controller) {
      const held: ResumableUiChunk[] = []
      let started = from === undefined
      try {
        while (!cancelled) {
          const next = await iterator.next()
          if (next.done === true) break
          for (const entry of projector.push(next.value, cursorOf(next.value))) {
            const item = { chunk: entry.chunk, resumeFrom: tokenOfEntry({ entry, fingerprint }) }
            if (started) {
              controller.enqueue(item)
              continue
            }
            if (
              from !== undefined &&
              entry.anchor.position === from.position &&
              entry.anchor.rowCursor === from.rowCursor &&
              entry.anchor.rowHash === from.rowHash
            ) {
              started = true
              controller.enqueue(item)
              continue
            }
            held.push(item)
          }
        }
        if (cancelled) return
        if (!started) for (const item of held) controller.enqueue(item)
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

/** The resumable stream as a ready `Response`, one `id:` frame per chunk and a final `[DONE]`. */
export const resumableUIMessageStreamResponse = (
  events: ResumableUiSource,
  options: ResumableUiStreamOptions = {},
): Response =>
  new Response(encodedFrames(resumableUIMessageStream(events, options)), {
    headers: UI_MESSAGE_STREAM_HEADERS,
  })

export const messagesOfChunks = async (chunks: readonly UIMessageChunk[]): Promise<UIMessage[]> => {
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

const readChunks = async (args: {
  events: ResumableUiSource
  options: UiStreamOptions
}): Promise<{ chunks: UIMessageChunk[]; anchor: ProjectionAnchor }> => {
  const projector = projectorOf({ options: args.options, metadataErrors: true })
  const chunks: UIMessageChunk[] = []
  let anchor: ProjectionAnchor = { position: 0, rowCursor: 0, rowHash: rowHashOf(undefined) }
  for await (const item of args.events) {
    const entries = projector.push(item, cursorOf(item))
    for (const entry of entries) {
      chunks.push(entry.chunk)
      anchor = entry.anchor
    }
  }
  return { chunks, anchor }
}

/**
 * Read a finite log to its end and return the messages a reload draws, plus the token of the last
 * one: the page shows `messages` and reconnects with `resumeFrom`, which replaces that last message.
 */
export const resumePointOf = async (
  events: ResumableUiSource,
  options: UiStreamOptions & { projectionKey?: string | undefined } = {},
): Promise<ResumePoint> => {
  const { chunks, anchor } = await readChunks({ events, options })
  return {
    messages: await messagesOfChunks(chunks),
    resumeFrom: resumeTokenOf({
      position: anchor.position,
      rowCursor: anchor.rowCursor,
      anchorHash: anchor.rowHash,
      fingerprint: projectionFingerprintOf({ options, projectionKey: options.projectionKey }),
    }),
  }
}
