import { describe, expect, test } from 'bun:test'

import type { JsonRpcMessage, MacClientFrame } from '@dltech/atlas-protocol/mac-link'

import { openBrowserChannel, UNREADABLE_RESULT } from '../browser-channel'

const SESSION = 's1'

const request = (id: string, extra: Record<string, unknown> = {}): JsonRpcMessage => ({
  jsonrpc: '2.0',
  id,
  method: 'browser',
  params: {
    sessionId: SESSION,
    callId: id,
    input: { action: 'click', tabId: 'tab-1', x: 4, y: 5 },
    ...extra,
  },
})

const waitFor = async (predicate: () => boolean): Promise<void> => {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (predicate()) return
    await Bun.sleep(5)
  }
  throw new Error('timed out waiting for a frame')
}

const streaming = () => {
  const encoder = new TextEncoder()
  let stream: ReadableStreamDefaultController<Uint8Array> | undefined
  const body = new ReadableStream<Uint8Array>({
    start: (controller) => {
      stream = controller
    },
  })
  const seen: { url?: string; init?: RequestInit | undefined } = {}
  let reached = false
  const fakeFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    reached = true
    seen.url = String(url)
    seen.init = init
    return new Response(body, { status: 200 })
  }) as unknown as typeof fetch
  return {
    fetch: fakeFetch,
    seen,
    reached: () => reached,
    push: (value: unknown) => stream?.enqueue(encoder.encode(`${JSON.stringify(value)}\n`)),
    end: () => stream?.close(),
  }
}

const harness = async (overrides: { fetch?: typeof fetch } = {}) => {
  const frames: MacClientFrame[] = []
  const logs: string[] = []
  const channel = await openBrowserChannel({
    channelId: 'chan',
    now: () => 0,
    log: (line) => logs.push(line),
    emit: (frame) => frames.push(frame),
    sessionId: SESSION,
    endpoint: 'http://127.0.0.1:9/browser-action',
    secret: 'secret-1',
    ...overrides,
  })
  return { channel, frames, logs }
}

describe('openBrowserChannel', () => {
  test('posts a browser request and relays the start activity before the result', async () => {
    const stream = streaming()
    const h = await harness({ fetch: stream.fetch })
    h.channel.send(request('call-1'))
    await waitFor(() => stream.reached())

    stream.push({ started: { tabId: 'tab-1', host: 'mail.example' } })
    await waitFor(() => h.frames.length === 1)
    expect(h.frames[0]).toEqual({
      type: 'rpc',
      channelId: 'chan',
      message: {
        jsonrpc: '2.0',
        method: 'browser.started',
        params: { tabId: 'tab-1', host: 'mail.example' },
      },
    })

    stream.push({
      result: { ok: true, message: 'Clicked', tabId: 'tab-1', host: 'mail.example' },
    })
    stream.end()
    await waitFor(() => h.frames.length === 2)
    expect(h.frames[1]).toEqual({
      type: 'rpc',
      channelId: 'chan',
      message: {
        jsonrpc: '2.0',
        id: 'call-1',
        result: { ok: true, message: 'Clicked', tabId: 'tab-1', host: 'mail.example' },
      },
    })

    expect(stream.seen.url).toBe('http://127.0.0.1:9/browser-action')
    if (stream.seen.init === undefined) throw new Error('the channel did not post')
    expect(stream.seen.init.method).toBe('POST')
    expect(stream.seen.init.headers).toEqual({
      'content-type': 'application/json',
      'x-atlas-desktop-secret': 'secret-1',
    })
    expect(JSON.parse(String(stream.seen.init.body))).toEqual(request('call-1').params)
  })

  test('forwards uploaded file bytes to the desktop executor', async () => {
    const stream = streaming()
    const h = await harness({ fetch: stream.fetch })
    const files = [{ name: 'report.pdf', mimeType: 'application/pdf', base64: 'AQID' }]
    h.channel.send(request('call-up', { files }))
    await waitFor(() => stream.reached())

    if (stream.seen.init === undefined) throw new Error('the channel did not post')
    expect(JSON.parse(String(stream.seen.init.body))).toEqual({
      sessionId: SESSION,
      callId: 'call-up',
      input: { action: 'click', tabId: 'tab-1', x: 4, y: 5 },
      files,
    })
    stream.push({ result: { ok: true, message: 'Uploaded report.pdf' } })
    stream.end()
    await waitFor(() => h.frames.length === 1)
  })

  test('refuses a request for another session without touching the socket', async () => {
    const stream = streaming()
    const h = await harness({ fetch: stream.fetch })
    h.channel.send(request('call-2', { sessionId: 's2' }))
    await waitFor(() => h.frames.length === 1)
    expect(h.frames[0]).toMatchObject({
      type: 'rpc',
      message: {
        id: 'call-2',
        result: { ok: false, message: 'This browser belongs to another session' },
      },
    })
    expect(stream.reached()).toBe(false)
  })

  test('answers an unsupported method with a JSON-RPC error', async () => {
    const h = await harness()
    h.channel.send({ jsonrpc: '2.0', id: 7, method: 'tools/list' })
    expect(h.frames).toEqual([
      {
        type: 'rpc',
        channelId: 'chan',
        message: {
          jsonrpc: '2.0',
          id: 7,
          error: { code: -32601, message: 'This channel only answers browser requests' },
        },
      },
    ])
  })

  test('fails a stream that ends without an answer', async () => {
    const stream = streaming()
    const h = await harness({ fetch: stream.fetch })
    h.channel.send(request('call-3'))
    await waitFor(() => stream.reached())
    stream.end()
    await waitFor(() => h.frames.length === 1)
    expect(h.frames[0]).toMatchObject({
      message: {
        id: 'call-3',
        result: { ok: false, message: 'The Mac did not answer the browser action' },
      },
    })
  })

  test('reports an unreachable or refusing Mac as a failure result', async () => {
    const refusing = await harness({
      fetch: (async () => new Response('no', { status: 503 })) as unknown as typeof fetch,
    })
    refusing.channel.send(request('call-4'))
    await waitFor(() => refusing.frames.length === 1)
    expect(refusing.frames[0]).toMatchObject({
      message: {
        id: 'call-4',
        result: { ok: false, message: 'The Mac could not run the browser action (503)' },
      },
    })

    const down = await harness({
      fetch: (async () => {
        throw new Error('ECONNREFUSED')
      }) as unknown as typeof fetch,
    })
    down.channel.send(request('call-5'))
    await waitFor(() => down.frames.length === 1)
    expect(down.frames[0]).toMatchObject({
      message: { id: 'call-5', result: { ok: false } },
    })
    expect(
      (down.frames[0] as { message: { result: { message: string } } }).message.result.message,
    ).toContain('ECONNREFUSED')
  })

  test('refuses mismatched call identities before reaching Electron', async () => {
    const stream = streaming()
    const h = await harness({ fetch: stream.fetch })
    h.channel.send(request('call-1', { callId: 'other' }))
    expect(stream.reached()).toBe(false)
    expect(h.frames[0]).toMatchObject({ message: { id: 'call-1', result: { ok: false } } })
  })

  test('closing the channel aborts the call and reports closed once', async () => {
    const stream = streaming()
    const h = await harness({ fetch: stream.fetch })
    h.channel.send(request('call-6'))
    await waitFor(() => stream.reached())
    const signal = stream.seen.init?.signal
    if (signal === undefined || signal === null) throw new Error('no abort signal')
    expect(signal.aborted).toBe(false)

    h.channel.close('closed by the host')
    expect(signal.aborted).toBe(true)
    h.channel.close('again')
    h.channel.send(request('call-7'))
    await Bun.sleep(10)

    expect(h.frames).toEqual([{ type: 'closed', channelId: 'chan', reason: 'closed by the host' }])
  })

  test('refuses a second call with the same id while the first runs', async () => {
    const stream = streaming()
    const h = await harness({ fetch: stream.fetch })
    h.channel.send(request('call-8'))
    await waitFor(() => stream.reached())
    h.channel.send(request('call-8'))
    await waitFor(() => h.frames.length === 1)
    expect(h.frames[0]).toMatchObject({
      message: {
        id: 'call-8',
        result: { ok: false, message: 'That browser call is already running' },
      },
    })
  })

  test('says the answer was unreadable when it cannot parse the result', async () => {
    const stream = streaming()
    const h = await harness({ fetch: stream.fetch })
    h.channel.send(request('call-10'))
    await waitFor(() => stream.reached())
    stream.push({ result: { ok: true, message: 'Clicked', unexpected: ['a'] } })
    stream.end()
    await waitFor(() => h.frames.length === 1)
    expect(h.frames[0]).toMatchObject({
      message: { id: 'call-10', result: { ok: false, message: UNREADABLE_RESULT } },
    })
  })

  test('drops a line that is not JSON and keeps reading', async () => {
    const stream = streaming()
    const h = await harness({ fetch: stream.fetch })
    h.channel.send(request('call-9'))
    await waitFor(() => stream.reached())
    stream.push('not a browser frame')
    stream.push({ result: { ok: false, message: 'No such tab' } })
    stream.end()
    await waitFor(() => h.frames.length === 1)
    expect(h.frames[0]).toMatchObject({
      message: { id: 'call-9', result: { ok: false, message: 'No such tab' } },
    })
  })
})
