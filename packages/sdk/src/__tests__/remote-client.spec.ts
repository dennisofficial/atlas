import { describe, expect, test } from 'bun:test'

import { enqueueRemote, remoteEvents } from '../remote/client'
import { RemoteHttpError, RemoteStreamEndedError } from '../remote/errors'
import type { HttpEventSinkOptions } from '../remote/sink'
import { httpEventSink } from '../remote/sink'
import type { RemoteFetch } from '../remote/types'

const shimOf =
  (status: number): RemoteFetch =>
  async () =>
    new Response(null, { status })

const catchOf = async (run: () => Promise<unknown>): Promise<unknown> => {
  try {
    await run()
    return undefined
  } catch (error) {
    return error
  }
}

describe('the remote client', () => {
  test('reports an ended run as a typed error instead of a bare 404', async () => {
    const error = await catchOf(() =>
      enqueueRemote({
        url: 'https://app.test/api/agent/enqueue',
        streamId: 'trip',
        text: 'hold the seat',
        fetch: shimOf(404),
      }),
    )

    expect(error).toBeInstanceOf(RemoteStreamEndedError)
    expect(error).toBeInstanceOf(RemoteHttpError)
    expect((error as RemoteStreamEndedError).status).toBe(404)
    expect((error as RemoteStreamEndedError).url).toBe('https://app.test/api/agent/enqueue')
  })

  test('names the base path when the event stream answers 404', async () => {
    const error = await catchOf(async () => {
      for await (const event of remoteEvents({
        url: 'https://app.test/api/agent/events',
        streamId: 'trip',
        fetch: shimOf(404),
      })) {
        void event
      }
    })

    expect(error).toBeInstanceOf(RemoteHttpError)
    expect((error as RemoteHttpError).status).toBe(404)
    expect((error as RemoteHttpError).message).toContain('basePath')
  })

  test('takes a fetch shim that has no runtime extra properties', () => {
    const localFetch: RemoteFetch = async (input) =>
      new Response(JSON.stringify({ input: String(input) }))

    const options: HttpEventSinkOptions = {
      url: 'https://app.test/api/agent/events',
      streamId: 'trip',
      fetch: localFetch,
    }

    expect(options.url).toContain('/api/agent/events')
    expect(httpEventSink({ ...options, fetch }).stats().failed).toBe(0)
  })
})
