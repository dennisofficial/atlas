import { UI_MESSAGE_STREAM_HEADERS, type UIMessageChunk } from 'ai'

/**
 * The AI SDK UI message stream as SSE, with the store cursor on each `id:` line. A browser sends the
 * last id back as `Last-Event-ID`, so pass that header as `after` on the next request.
 */
export const sseStreamOf = (args: {
  stream: ReadableStream<UIMessageChunk>
  id: () => number | undefined
}): ReadableStream<Uint8Array> => {
  const encoder = new TextEncoder()
  return args.stream.pipeThrough(
    new TransformStream<UIMessageChunk, Uint8Array>({
      transform(chunk, controller) {
        const cursor = args.id()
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
