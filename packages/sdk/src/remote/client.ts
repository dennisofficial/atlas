import { RemoteHttpError, RemoteStreamEndedError } from './errors'
import { headersOf } from './http'
import type { RemoteAuth, RemoteEvent, RemoteFetch } from './types'

export type RemoteClientOptions = RemoteAuth & {
  url: string
  streamId: string
  fetch?: RemoteFetch | undefined
  signal?: AbortSignal | undefined
  /** Start after this many events, so a reconnect does not repeat what the page already has. */
  after?: number | undefined
}

const URL_HINT = 'Check the URL and the handler’s basePath.'

const eventOf = (data: string): RemoteEvent | undefined => {
  try {
    const parsed: unknown = JSON.parse(data)
    if (typeof parsed !== 'object' || parsed === null) return undefined
    if (!('type' in parsed) || typeof parsed.type !== 'string') return undefined
    return parsed as RemoteEvent
  } catch {
    return undefined
  }
}

const linesOf = async function* (body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    const next = await reader.read()
    if (next.done === true) return
    buffer += decoder.decode(next.value, { stream: true })
    let index = buffer.indexOf('\n')
    while (index >= 0) {
      const line = buffer.slice(0, index).replace(/\r$/, '')
      buffer = buffer.slice(index + 1)
      yield line
      index = buffer.indexOf('\n')
    }
  }
}

/**
 * Follow the events of a live run over HTTP. The iterable ends when the stream ends or the signal
 * aborts. Pass it straight to `toUIMessageStream` to draw the run.
 */
export const remoteEvents = async function* (
  options: RemoteClientOptions,
): AsyncGenerator<RemoteEvent> {
  const url = new URL(options.url)
  url.searchParams.set('stream', options.streamId)
  if (options.after !== undefined) url.searchParams.set('after', String(options.after))
  const response = await (options.fetch ?? fetch)(url, {
    method: 'GET',
    headers: await headersOf(options, { accept: 'text/event-stream' }),
    ...(options.signal === undefined ? {} : { signal: options.signal }),
  })
  if (!response.ok || response.body === null)
    throw new RemoteHttpError({
      what: 'event stream',
      status: response.status,
      url: url.toString(),
      ...(response.status === 404 ? { hint: URL_HINT } : {}),
    })
  for await (const line of linesOf(response.body)) {
    if (!line.startsWith('data:')) continue
    const event = eventOf(line.slice(5).trim())
    if (event !== undefined) yield event
  }
}

export type EnqueueResult = { accepted: boolean; pending: number }

/**
 * Post one message into a live run's inbox. A repeated key keeps one inbox row. It rejects with
 * `RemoteStreamEndedError` when no live run owns the stream.
 */
export const enqueueRemote = async (
  options: RemoteClientOptions & { text: string; idempotencyKey?: string | undefined },
): Promise<EnqueueResult> => {
  const response = await (options.fetch ?? fetch)(options.url, {
    method: 'POST',
    headers: await headersOf(options, { 'content-type': 'application/json' }),
    body: JSON.stringify({
      streamId: options.streamId,
      text: options.text,
      ...(options.idempotencyKey === undefined ? {} : { idempotencyKey: options.idempotencyKey }),
    }),
  })
  if (response.status === 404) throw new RemoteStreamEndedError({ url: options.url })
  if (!response.ok)
    throw new RemoteHttpError({ what: 'enqueue', status: response.status, url: options.url })
  return (await response.json()) as EnqueueResult
}
