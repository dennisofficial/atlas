import { afterAll, beforeAll, describe, expect, it } from 'bun:test'

import { CLEARED_RETURN_COOKIE, startHttpApp, type RunningHttpApp } from './http-app'

const CALLBACK_PATH = '/mcp-oauth/callback'

describe('the agent host http surface', () => {
  let app: RunningHttpApp

  beforeAll(async () => {
    app = await startHttpApp()
  })

  afterAll(async () => {
    await app.close()
  })

  it('always redirects a callback, to the app scheme for ios', async () => {
    const web = await fetch(`${app.url}${CALLBACK_PATH}?state=abc`, { redirect: 'manual' })
    const ios = await fetch(`${app.url}${CALLBACK_PATH}?state=ios`, { redirect: 'manual' })
    const bare = await fetch(`${app.url}${CALLBACK_PATH}`, { redirect: 'manual' })

    expect(web.status).toBe(302)
    expect(web.headers.get('location')).toContain('atlasReturn=connected')
    expect(ios.status).toBe(302)
    expect(ios.headers.get('location')).toStartWith('atlas:///settings/integrations?')
    expect(bare.status).toBe(302)
    expect(web.headers.get('cache-control')).toBe('no-store')
  })

  it('clears the return cookie the framework set, on the callback', async () => {
    const callback = await fetch(`${app.url}${CALLBACK_PATH}?state=state-1`, {
      redirect: 'manual',
      headers: { cookie: 'atlas_return=sealed' },
    })

    expect(callback.headers.get('set-cookie')).toBe(CLEARED_RETURN_COOKIE)
  })

  it('answers the retired mcp sign-in start link with 404', async () => {
    const retired = await fetch(`${app.url}/mcp-oauth/start/state-1?surface=ios`, {
      redirect: 'manual',
    })

    expect(retired.status).toBe(404)
  })

  it('answers the retired websocket stream path with 404', async () => {
    const plain = await fetch(`${app.url}/stream`)
    const upgrade = await fetch(`${app.url}/stream`, {
      headers: {
        Upgrade: 'websocket',
        Connection: 'Upgrade',
        'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==',
        'Sec-WebSocket-Version': '13',
      },
    })

    expect(plain.status).toBe(404)
    expect(upgrade.status).toBe(404)
  })

  it('answers an unknown path with 404', async () => {
    const response = await fetch(`${app.url}/nope`)

    expect(response.status).toBe(404)
  })

  it('reports healthy until the drain starts and unhealthy while draining', async () => {
    const before = await fetch(`${app.url}/healthz`)
    expect(before.status).toBe(200)
    expect(await before.json()).toEqual({ ok: true, connections: 0 })

    app.stream.drain()

    const during = await fetch(`${app.url}/healthz`)
    expect(during.status).toBe(503)
    expect(await during.json()).toEqual({ ok: false, connections: 0 })
  })
})
