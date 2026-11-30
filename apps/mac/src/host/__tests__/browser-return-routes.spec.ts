import { afterEach, describe, expect, it } from 'bun:test'

import { createDesktopHost } from '../index'
import { SESSION_COOKIE } from '../guard'
import { createBrowserReturnRoutes } from '../browser-return-routes'

const API = 'https://api.test'
const PREFIX = '/desktop/browser-return'
const START_URL = `${API}/return/start/state-1`

const cleanups: (() => void)[] = []
afterEach(() => {
  for (const stop of cleanups.splice(0)) stop()
})

const fixture = (args: { opens?: boolean; throws?: boolean } = {}) => {
  const opened: string[] = []
  const routes = createBrowserReturnRoutes({
    apiOrigin: API,
    open: (url) => {
      opened.push(url)
      if (args.throws === true) throw new Error('no browser')
      return args.opens ?? true
    },
  })
  cleanups.push(routes.stop)
  const request = async (input: { action: string; method?: string; body?: unknown }) => {
    const request = new Request(`http://127.0.0.1${PREFIX}/${input.action}`, {
      method: input.method ?? 'POST',
      ...(input.body === undefined ? {} : { body: JSON.stringify(input.body) }),
    })
    const response = await routes.handler(request, new URL(request.url).pathname)
    if (response === undefined) throw new Error('no route')
    return response
  }
  const start = (url = START_URL) => request({ action: 'start', body: { url } })
  const status = (state = 'state-1') => request({ action: `status?state=${state}`, method: 'GET' })
  const portOf = () => Number(new URL(opened[0] ?? '').searchParams.get('port'))
  const returned = (query: string) => fetch(`http://127.0.0.1:${portOf()}/atlas-return?${query}`)
  return { routes, request, start, status, returned, opened, portOf }
}

describe('Mac browser-return routes', () => {
  it('binds a loopback, opens the start link as the desktop surface and returns the state', async () => {
    const f = fixture()
    const response = await f.start()
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ state: 'state-1' })
    const opened = new URL(f.opened[0] ?? '')
    expect(`${opened.origin}${opened.pathname}`).toBe(START_URL)
    expect(opened.searchParams.get('surface')).toBe('desktop')
    expect(f.portOf()).toBeGreaterThan(0)
    expect(await (await f.status()).json()).toEqual({ pending: true })
  })

  it('reports the outcome after the browser returns and answers a page with no links', async () => {
    const f = fixture()
    await f.start()
    const page = await f.returned('atlasReturn=connected&atlasState=state-1')
    const html = await page.text()
    expect(html).toContain('Done.')
    expect(html).toContain('You can close this tab.')
    expect(html).not.toContain('<a')
    expect(await (await f.status()).json()).toEqual({
      pending: false,
      outcome: { result: 'connected' },
    })
  })

  it('reports a failed outcome with its reason', async () => {
    const f = fixture()
    await f.start()
    const page = await f.returned(
      'atlasReturn=failed&atlasState=state-1&atlasReason=access%20denied',
    )
    expect(await page.text()).toContain("Couldn't finish the sign-in: access denied.")
    expect(await (await f.status()).json()).toEqual({
      pending: false,
      outcome: { result: 'failed', reason: 'access denied' },
    })
  })

  it('refuses a url that is not a start link on the configured API origin', async () => {
    const f = fixture()
    for (const url of [
      'https://evil.test/return/start/state-1',
      `${API}/other/state-1`,
      'not a url',
    ])
      expect((await f.start(url)).status).toBe(400)
    expect((await f.request({ action: 'start', body: {} })).status).toBe(400)
    expect(f.opened).toEqual([])
  })

  it('stops the listener and ends the status without an outcome', async () => {
    const f = fixture()
    await f.start()
    const port = f.portOf()
    const stopped = await f.request({ action: 'stop', body: { state: 'state-1' } })
    expect(stopped.status).toBe(204)
    await expect(fetch(`http://127.0.0.1:${port}/atlas-return`)).rejects.toBeDefined()
    expect(await (await f.status()).json()).toEqual({ pending: false })
  })

  it('keeps one listener per state', async () => {
    const f = fixture()
    await f.start()
    const first = f.portOf()
    await f.start()
    await expect(fetch(`http://127.0.0.1:${first}/atlas-return`)).rejects.toBeDefined()
    expect(await (await f.status()).json()).toEqual({ pending: true })
  })

  it('answers 404 for a state it never started', async () => {
    const f = fixture()
    expect((await f.status('unknown')).status).toBe(404)
  })

  it('signals fallback when the browser cannot open', async () => {
    for (const args of [{ opens: false }, { throws: true }]) {
      const f = fixture(args)
      const response = await f.start()
      expect(response.status).toBe(502)
      expect(await response.json()).toMatchObject({ fallback: true })
    }
  })

  it('closes listeners when the host stops', async () => {
    const f = fixture()
    await f.start()
    const port = f.portOf()
    f.routes.stop()
    await expect(fetch(`http://127.0.0.1:${port}/atlas-return`)).rejects.toBeDefined()
  })

  it('is guarded by the desktop cookie and the same-origin check on the host', async () => {
    const secret = 's'.repeat(64)
    const opened: string[] = []
    const host = await createDesktopHost({
      apiOrigin: API,
      appOrigin: 'http://127.0.0.1:1',
      secret,
      auth: {
        store: {
          token: () => undefined,
          email: () => undefined,
          deviceId: () => 'device',
          save: () => {},
          saveDeviceId: () => {},
          clear: () => {},
        },
      },
      openExternal: (url) => {
        opened.push(url)
        return true
      },
    })
    try {
      const body = JSON.stringify({ url: START_URL })
      const anonymous = await fetch(`${host.url}${PREFIX}/start`, { method: 'POST', body })
      const crossSite = await fetch(`${host.url}${PREFIX}/start`, {
        method: 'POST',
        headers: { cookie: `${SESSION_COOKIE}=${secret}`, 'sec-fetch-site': 'cross-site' },
        body,
      })
      const own = await fetch(`${host.url}${PREFIX}/start`, {
        method: 'POST',
        headers: { cookie: `${SESSION_COOKIE}=${secret}` },
        body,
      })
      expect(anonymous.status).toBe(403)
      expect(crossSite.status).toBe(403)
      expect(own.status).toBe(200)
      expect(new URL(opened[0] ?? '').searchParams.get('surface')).toBe('desktop')
      await fetch(`${host.url}${PREFIX}/stop`, {
        method: 'POST',
        headers: { cookie: `${SESSION_COOKIE}=${secret}` },
        body: JSON.stringify({ state: 'state-1' }),
      })
    } finally {
      await host.stop()
    }
  })
})
