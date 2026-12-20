import { authorized, batchOf, bodyOf, isRecord, type HandlerAuth } from './http'
import type { RemoteEventHub } from './hub'
import type { RemoteEvent } from './types'

const HEARTBEAT_MS = 15_000

export type { HandlerAuth } from './http'
export { MAX_BATCH_BYTES } from './http'

export type RemoteHandlerOptions = HandlerAuth & {
  hub: RemoteEventHub
  /** The live agent for a stream, or `undefined` when no run owns it. */
  agentFor: (streamId: string) =>
    | {
        enqueue(input: string, options?: { idempotencyKey?: string | undefined }): Promise<number>
        status(): Promise<{ pendingInputs: number }>
      }
    | undefined
  heartbeatMs?: number | undefined
}

export type RemoteHandlers = {
  events: (request: Request) => Promise<Response>
  enqueue: (request: Request) => Promise<Response>
}

const sseStream = (args: {
  hub: RemoteEventHub
  streamId: string
  after: number
  signal: AbortSignal
  heartbeatMs: number
}): ReadableStream<Uint8Array> => {
  const encoder = new TextEncoder()
  const lifetime = new AbortController()
  const abort = (): void => lifetime.abort()
  args.signal.addEventListener('abort', abort, { once: true })
  if (args.signal.aborted) lifetime.abort()
  let iterator: AsyncIterator<RemoteEvent> | undefined
  let timer: ReturnType<typeof setInterval> | undefined
  let stopped = false
  const stop = async (): Promise<void> => {
    if (stopped) return
    stopped = true
    if (timer !== undefined) clearInterval(timer)
    timer = undefined
    args.signal.removeEventListener('abort', abort)
    lifetime.abort()
    try {
      await iterator?.return?.()
    } catch {}
    args.hub.release(args.streamId)
  }
  return new ReadableStream<Uint8Array>({
    start(controller) {
      iterator = args.hub
        .subscribe({ streamId: args.streamId, after: args.after, signal: lifetime.signal })
        [Symbol.asyncIterator]()
      timer = setInterval(() => {
        if ((controller.desiredSize ?? 1) > 0) controller.enqueue(encoder.encode(': ping\n\n'))
      }, args.heartbeatMs)
    },
    async pull(controller) {
      const next = await iterator?.next()
      if (stopped) return
      if (next === undefined || next.done === true) {
        await stop()
        controller.close()
        return
      }
      controller.enqueue(encoder.encode(`data: ${JSON.stringify(next.value)}\n\n`))
    },
    async cancel() {
      await stop()
    },
  })
}

/** A fetch handler that receives event batches and re-exposes them as a Server-Sent Events stream. */
export const eventsHandler = (options: RemoteHandlerOptions) => {
  const heartbeatMs = options.heartbeatMs ?? HEARTBEAT_MS
  return async (request: Request): Promise<Response> => {
    if (!(await authorized(options, request))) return new Response(null, { status: 401 })
    const url = new URL(request.url)
    const streamId = url.searchParams.get('stream') ?? ''
    if (request.method === 'GET') {
      if (streamId === '') return new Response('Expected a stream id.', { status: 400 })
      const after = Number(url.searchParams.get('after') ?? '0')
      const signal = request.signal
      return new Response(
        sseStream({
          hub: options.hub,
          streamId,
          after: Number.isFinite(after) ? after : 0,
          signal,
          heartbeatMs,
        }),
        {
          headers: {
            'content-type': 'text/event-stream',
            'cache-control': 'no-cache, no-transform',
            connection: 'keep-alive',
            'x-accel-buffering': 'no',
          },
        },
      )
    }
    if (request.method !== 'POST') return new Response(null, { status: 405 })
    const batch = batchOf(await bodyOf(request))
    if (batch === undefined) return new Response(null, { status: 400 })
    const result = options.hub.accept(batch)
    return Response.json({
      stored: result === 'stored',
      events: options.hub.cursor(batch.streamId),
    })
  }
}

/** A fetch handler that posts one message into a live run's inbox. */
export const enqueueHandler = (options: RemoteHandlerOptions) => {
  return async (request: Request): Promise<Response> => {
    if (!(await authorized(options, request))) return new Response(null, { status: 401 })
    if (request.method !== 'POST') return new Response(null, { status: 405 })
    const value = await bodyOf(request)
    if (!isRecord(value) || typeof value.streamId !== 'string' || typeof value.text !== 'string') {
      return new Response('Expected a stream id and text.', { status: 400 })
    }
    const agent = options.agentFor(value.streamId)
    if (agent === undefined) return new Response('No live run owns this stream.', { status: 404 })
    const idempotencyKey =
      typeof value.idempotencyKey === 'string' ? value.idempotencyKey : undefined
    await agent.enqueue(value.text, { idempotencyKey })
    const { pendingInputs } = await agent.status()
    return Response.json({ accepted: true, pending: pendingInputs })
  }
}

/** One fetch handler for both: `POST/GET <base>/events` and `POST <base>/enqueue`. */
export const remoteHandler = (
  options: RemoteHandlerOptions & { basePath?: string | undefined },
) => {
  const base = (options.basePath ?? '').replace(/\/+$/, '')
  const events = eventsHandler(options)
  const enqueue = enqueueHandler(options)
  return async (request: Request): Promise<Response> => {
    const path = new URL(request.url).pathname
    if (path === `${base}/events`) return events(request)
    if (path === `${base}/enqueue`) return enqueue(request)
    return new Response(null, { status: 404 })
  }
}
