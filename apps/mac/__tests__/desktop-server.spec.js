import { afterEach, describe, expect, test } from 'bun:test'

import { secretMatches, startDesktopServer } from '../desktop-server.js'

const SECRET = 'secret-1'
const RECT = { x: 0, y: 0, width: 640, height: 480 }
const running = []

const serve = async () => {
  const applied = []
  const started = await startDesktopServer({
    panes: { apply: (command) => applied.push(command) },
    updates: { status: async () => ({ state: 'idle' }) },
    secret: SECRET,
  })
  running.push(started.server)
  return { ...started, applied }
}

const post = (origin, body, headers = {}) =>
  fetch(`${origin}/pane`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })

afterEach(() => {
  for (const server of running.splice(0)) server.close()
})

describe('secretMatches', () => {
  test('needs the exact secret', () => {
    expect(secretMatches({ provided: SECRET, secret: SECRET })).toBe(true)
    expect(secretMatches({ provided: 'secret-2', secret: SECRET })).toBe(false)
    expect(secretMatches({ provided: undefined, secret: SECRET })).toBe(false)
    expect(secretMatches({ provided: SECRET, secret: undefined })).toBe(false)
  })
})

describe('the helper loopback', () => {
  test('refuses a command that carries no secret', async () => {
    const { origin, applied } = await serve()
    const response = await post(origin, { kind: 'hide', id: 'pane:s1:t1' })
    expect(response.status).toBe(403)
    expect(applied).toEqual([])
  })

  test('refuses a command that carries the wrong secret', async () => {
    const { origin, applied } = await serve()
    const response = await post(
      origin,
      { kind: 'hide', id: 'pane:s1:t1' },
      { 'x-atlas-desktop-secret': 'other' },
    )
    expect(response.status).toBe(403)
    expect(applied).toEqual([])
  })

  test('applies a command the host forwards with the secret', async () => {
    const { origin, applied } = await serve()
    const response = await post(
      origin,
      { kind: 'show', id: 'pane:s1:t1', url: 'https://example.com', rect: RECT },
      { 'x-atlas-desktop-secret': SECRET },
    )
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true })
    expect(applied).toEqual([
      { kind: 'show', id: 'pane:s1:t1', url: 'https://example.com', rect: RECT },
    ])
  })

  test('applies a command the host forwards inside an id envelope', async () => {
    const { origin, applied } = await serve()
    const response = await post(
      origin,
      { id: 'pane:s1:t1', command: { kind: 'close' } },
      { 'x-atlas-desktop-secret': SECRET },
    )
    expect(response.status).toBe(200)
    expect(applied).toEqual([{ kind: 'close', id: 'pane:s1:t1' }])
  })

  test('refuses a command it cannot validate', async () => {
    const { origin, applied } = await serve()
    const response = await post(
      origin,
      { kind: 'setRect', id: 'a', rect: { ...RECT, width: -1 } },
      { 'x-atlas-desktop-secret': SECRET },
    )
    expect(response.status).toBe(400)
    expect(applied).toEqual([])
  })

  test('keeps answering the update route without the pane secret', async () => {
    const { origin } = await serve()
    const response = await fetch(`${origin}/update/status`)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ state: 'idle' })
  })

  test('answers 404 for a path it does not serve', async () => {
    const { origin } = await serve()
    const response = await fetch(`${origin}/elsewhere`)
    expect(response.status).toBe(404)
  })
})
