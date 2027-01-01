import { afterEach, describe, expect, test } from 'bun:test'

import { watchCommandOutput } from '@dltech/atlas-client/session'
import type { CommandOutputFrame } from '@dltech/atlas-protocol'

import { createSessionClient } from '../session-client'

type Seen = {
  path: string
  input: unknown
  authorization: string | null
  clientVersion: string | null
}

type Served = {
  url: string
  requests: Seen[]
  closed: () => number
  send: (frame: CommandOutputFrame) => void
  stop: () => void
}

const encoder = new TextEncoder()

const serveWatch = (): Served => {
  const requests: Seen[] = []
  const streams = new Set<ReadableStreamDefaultController<Uint8Array>>()
  let closed = 0

  const server = Bun.serve({
    port: 0,
    idleTimeout: 0,
    fetch: (request) => {
      const url = new URL(request.url)
      requests.push({
        path: url.pathname,
        input: JSON.parse(url.searchParams.get('input') ?? 'null'),
        authorization: request.headers.get('authorization'),
        clientVersion: request.headers.get('atlas-client-version'),
      })
      let held: ReadableStreamDefaultController<Uint8Array> | undefined
      const body = new ReadableStream<Uint8Array>({
        start: (controller) => {
          held = controller
          streams.add(controller)
          controller.enqueue(encoder.encode('event: connected\ndata: {}\n\n'))
        },
        cancel: () => {
          if (held !== undefined) streams.delete(held)
          closed += 1
        },
      })
      return new Response(body, { headers: { 'content-type': 'text/event-stream' } })
    },
  })

  return {
    url: `http://localhost:${server.port}`,
    requests,
    closed: () => closed,
    send: (frame) => {
      for (const stream of streams) {
        stream.enqueue(encoder.encode(`data: ${JSON.stringify(frame)}\n\n`))
      }
    },
    stop: () => void server.stop(true),
  }
}

const until = async (holds: () => boolean): Promise<void> => {
  const deadline = Date.now() + 5_000
  while (!holds()) {
    if (Date.now() > deadline) throw new Error('the condition never held')
    await Bun.sleep(5)
  }
}

const served: Served[] = []

afterEach(() => {
  for (const server of served.splice(0)) server.stop()
})

describe('the command output subscription of the terminal client', () => {
  test('carries the bearer token, delivers frames and closes the request on stop', async () => {
    const server = serveWatch()
    served.push(server)
    const client = createSessionClient({
      apiUrl: server.url,
      token: 'token-1',
      clientVersion: '1.2.3',
      onAuthLost: () => undefined,
    })
    const texts: string[] = []

    const stop = watchCommandOutput({
      call: { sessionId: 'session-one', callId: 'call-1' },
      subscribe: client.subscribeCommandOutput,
      onText: (text) => texts.push(text),
    })

    await until(() => server.requests.length === 1)
    expect(server.requests[0]).toEqual({
      path: '/v1/trpc/commandOutput.watch',
      input: { sessionId: 'session-one', callId: 'call-1' },
      authorization: 'Bearer token-1',
      clientVersion: '1.2.3',
    })

    server.send({ epoch: 1, source: 'run-1', offset: 0, text: 'compiling\n' })
    await until(() => texts.length === 1)
    server.send({ epoch: 1, source: 'run-1', offset: 10, text: 'linking\n' })
    await until(() => texts.length === 2)
    expect(texts).toEqual(['compiling\n', 'compiling\nlinking\n'])

    stop()
    await until(() => server.closed() === 1)
    expect(server.requests).toHaveLength(1)
    client.close()
  })
})
