import type { RemoteEventHub } from './hub'
import type { RemoteBatch, RemoteEvent } from './types'

export const MAX_BATCH_BYTES = 512 * 1024

const HEARTBEAT_MS = 15_000

export type HandlerAuth = {
  /** Check every request yourself, for example against a session or a signature. */
  authorize?: ((request: Request) => boolean | Promise<boolean>) | undefined
  /** Accept only `Authorization: Bearer <token>`. */
  token?: string | undefined
}

export type RemoteHandlerOptions = HandlerAuth & {
  hub: RemoteEventHub
  /** The live agent for a stream, or `undefined` when no run owns it. */
  agentFor: (
    streamId: string,
  ) =>
    | { enqueue(input: string, options?: { idempotencyKey?: string | undefined }): Promise<number> }
    | undefined
  heartbeatMs?: number | undefined
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const equalConstantTime = (left: string, right: string): boolean => {
  const a = new TextEncoder().encode(left)
  const b = new TextEncoder().encode(right)
  let difference = a.length ^ b.length
  const length = Math.max(a.length, b.length)
  for (let index = 0; index < length; index += 1) difference |= (a[index] ?? 0) ^ (b[index] ?? 0)
  return difference === 0
}

const authorized = async (options: HandlerAuth, request: Request): Promise<boolean> => {
  if (options.authorize !== undefined) return options.authorize(request)
  if (options.token === undefined) return true
  return equalConstantTime(request.headers.get('authorization') ?? '', `Bearer ${options.token}`)
}

const bodyOf = async (request: Request): Promise<unknown> => {
  const length = Number(request.headers.get('content-length') ?? '0')
  if (Number.isFinite(length) && length > MAX_BATCH_BYTES) return undefined
  const text = await request.text()
  if (text.length > MAX_BATCH_BYTES) return undefined
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

const batchOf = (value: unknown): RemoteBatch | undefined => {
  if (!isRecord(value)) return undefined
  const { streamId, seq, events, dropped, epoch } = value
  if (typeof streamId !== 'string' || streamId === '') return undefined
  if (typeof seq !== 'number' || !Number.isInteger(seq) || seq < 0) return undefined
  if (!Array.isArray(events)) return undefined
  return {
    streamId,
    seq,
    events: events as RemoteEvent[],
    ...(typeof epoch === 'string' ? { epoch } : {}),
    ...(typeof dropped === 'number' ? { dropped } : {}),
  }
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
    const pending = await agent.enqueue(value.text, { idempotencyKey })
    return Response.json({ accepted: true, pending })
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
