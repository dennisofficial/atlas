import { UI_MESSAGE_STREAM_HEADERS, type UIMessageChunk } from 'ai'

const CURSOR = Symbol.for('@dltech/atlas-sdk/sse-cursor')

/** Attach the store cursor a reconnect resumes after: the start of the message this frame draws. */
export const withSseCursor = (
  chunk: UIMessageChunk,
  cursor: number | undefined,
): UIMessageChunk => {
  if (cursor === undefined) return chunk
  Object.defineProperty(chunk, CURSOR, { value: cursor, enumerable: false })
  return chunk
}

export const sseCursorOf = (chunk: UIMessageChunk): number | undefined => {
  const value: unknown = (chunk as Record<PropertyKey, unknown>)[CURSOR]
  return typeof value === 'number' ? value : undefined
}

/**
 * The AI SDK UI message stream as SSE, with the store cursor to resume from on each `id:` line. A
 * browser sends the last id back as `Last-Event-ID`, so pass that header as `after` on the next
 * request. A frame that carries its own cursor uses it; otherwise the cursor comes from `id`.
 */
export const sseStreamOf = (args: {
  stream: ReadableStream<UIMessageChunk>
  id: () => number | undefined
}): ReadableStream<Uint8Array> => {
  const encoder = new TextEncoder()
  return args.stream.pipeThrough(
    new TransformStream<UIMessageChunk, Uint8Array>({
      transform(chunk, controller) {
        const cursor = sseCursorOf(chunk) ?? args.id()
        const idLine = cursor === undefined ? '' : `id: ${String(cursor)}\n`
        controller.enqueue(encoder.encode(`${idLine}data: ${JSON.stringify(chunk)}\n\n`))
      },
      flush(controller) {
        controller.enqueue(encoder.encode('data: [DONE]\n\n'))
      },
    }),
  )
}

export const sseResponseOf = (args: {
  stream: ReadableStream<UIMessageChunk>
  id: () => number | undefined
}): Response =>
  new Response(sseStreamOf(args), {
    headers: UI_MESSAGE_STREAM_HEADERS,
  })
