import { afterEach, describe, expect, test } from 'bun:test'
import { connect } from 'node:net'

import { startDesktopServer } from '../desktop-server.js'

const SECRET = 'secret-1'
const running = []

const serve = async ({ execute }) => {
  const started = await startDesktopServer({
    panes: { apply: () => undefined },
    updates: { status: async () => ({ state: 'idle' }) },
    secret: SECRET,
    browser: execute === undefined ? undefined : { execute },
  })
  running.push(started.server)
  return started
}

const post = (origin, body, { secret = SECRET, signal } = {}) =>
  fetch(`${origin}/browser-action`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-atlas-desktop-secret': secret },
    body: JSON.stringify(body),
    signal,
  })

const linesOf = async (response) => {
  const text = await response.text()
  return text
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line))
}

const request = { sessionId: 's1', callId: 'c1', input: { action: 'click', tabId: 'tab-1' } }

afterEach(() => {
  for (const server of running.splice(0)) server.close()
})

describe('the browser action loopback', () => {
  test('streams the start activity before the result', async () => {
    const seen = []
    const { origin } = await serve({
      execute: async (body, { onStarted }) => {
        seen.push(body)
        onStarted({ tabId: 'tab-1', host: 'mail.example' })
        return { ok: true, message: 'Clicked', tabId: 'tab-1', host: 'mail.example' }
      },
    })

    const response = await post(origin, request)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('application/x-ndjson')
    expect(await linesOf(response)).toEqual([
      { started: { tabId: 'tab-1', host: 'mail.example' } },
      { result: { ok: true, message: 'Clicked', tabId: 'tab-1', host: 'mail.example' } },
    ])
    expect(seen).toEqual([request])
  })

  test('sends only a result when the action fails before it starts', async () => {
    const { origin } = await serve({
      execute: async () => ({ ok: false, message: 'That browser tab is not open' }),
    })

    expect(await linesOf(await post(origin, request))).toEqual([
      { result: { ok: false, message: 'That browser tab is not open' } },
    ])
  })

  test('turns a throwing control into a typed failure', async () => {
    const { origin } = await serve({
      execute: async () => {
        throw new Error('boom')
      },
    })

    expect(await linesOf(await post(origin, request))).toEqual([
      { result: { ok: false, message: 'The browser action failed' } },
    ])
  })

  test('refuses a wrong secret, a missing control and a body that is not JSON', async () => {
    const { origin } = await serve({
      execute: async () => ({ ok: true, message: 'Done' }),
    })
    expect((await post(origin, request, { secret: 'other' })).status).toBe(403)

    const raw = await fetch(`${origin}/browser-action`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-atlas-desktop-secret': SECRET },
      body: '{',
    })
    expect(raw.status).toBe(400)

    const bare = await serve({})
    expect((await post(bare.origin, request)).status).toBe(503)
  })

  test('cancels a running action when the caller disconnects', async () => {
    let enter
    const entered = new Promise((resolve) => {
      enter = resolve
    })
    let aborted
    const gone = new Promise((resolve) => {
      aborted = resolve
    })
    let cancelled = false
    const { origin } = await serve({
      execute: (_body, { signal }) => {
        enter()
        return new Promise((resolve) => {
          signal.addEventListener('abort', () => {
            cancelled = true
            resolve({ ok: false, message: 'The browser action was cancelled' })
            aborted()
          })
        })
      },
    })

    const body = JSON.stringify(request)
    const socket = connect(Number(new URL(origin).port), '127.0.0.1')
    await new Promise((resolve) => socket.once('connect', resolve))
    socket.write(
      `POST /browser-action HTTP/1.1\r\nhost: 127.0.0.1\r\ncontent-type: application/json\r\nx-atlas-desktop-secret: ${SECRET}\r\ncontent-length: ${Buffer.byteLength(body)}\r\n\r\n${body}`,
    )
    await entered
    expect(cancelled).toBe(false)
    socket.destroy()
    await gone
    expect(cancelled).toBe(true)
  })
})
