import { seedUser, useTestDatabase } from '@dltech/atlas-db/testing'
import { FakeMediaStore } from '@dltech/atlas-media/testing'
import { beforeEach, describe, expect, it } from 'bun:test'

import { MCP_SERVER_COLUMNS } from '../../../_lib/mcp-server-columns'
import { ContextDevClient } from '../context-dev'
import { McpIconService } from '../mcp-icon-service'
import {
  dataUriOf,
  fakeFetchOf,
  imageResponse,
  pngOf,
  publicResolver,
  svgOf,
  type Route,
} from './icon-fixtures'

const OWNER = { userId: 'icon-user', projectId: null, groupId: null }

const API = 'https://api.example.test'

const CONTEXT_DEV = 'https://api.context.dev/v1/brand/retrieve'

const DAY_MS = 24 * 60 * 60 * 1000

const brandBody = (logos: unknown[]) => Response.json({ brand: { logos } })

const logo = (url: string, mode = 'light') => ({
  url,
  type: 'icon',
  mode,
  resolution: { aspect_ratio: 1 },
})

describe('McpIconService', () => {
  const database = useTestDatabase()
  let clock = new Date('2026-11-30T00:00:00Z')
  let media: FakeMediaStore
  let pending: Promise<unknown>[]

  beforeEach(async () => {
    clock = new Date('2026-11-30T00:00:00Z')
    media = new FakeMediaStore()
    pending = []
    await seedUser({ db: database().db, id: OWNER.userId })
    await database()
      .db.orm.public.McpServer.select(...MCP_SERVER_COLUMNS)
      .create({
        id: 'srv-linear',
        name: 'linear',
        sealedSpec: 'sealed',
        userId: OWNER.userId,
      })
  })

  const serviceOf = (args: {
    routes: Record<string, Route>
    apiKey?: string | undefined
    resolveHost?: (host: string) => Promise<string[]>
  }) => {
    const fake = fakeFetchOf(args.routes)
    const service = new McpIconService({
      db: database().db,
      media,
      fetch: fake.fetch,
      brand: new ContextDevClient({ apiKey: args.apiKey, fetch: fake.fetch }),
      publicUrl: API,
      background: { keepAlive: (work) => pending.push(work) },
      now: () => clock,
      resolveHost: args.resolveHost ?? publicResolver,
    })
    return { service, calls: fake.calls }
  }

  const rowOf = (host: string) => database().db.orm.public.McpIcon.first({ host })

  const request = (extra: Record<string, unknown> = {}) => ({
    name: 'linear',
    owner: OWNER,
    url: 'https://mcp.linear.app/sse',
    ...extra,
  })

  it('stores a same-origin server icon and answers its stable atlas url', async () => {
    const bytes = pngOf(64)
    const { service } = serviceOf({
      routes: { 'https://mcp.linear.app/icon.png': imageResponse(bytes) },
    })

    const icon = await service.resolve(
      request({ serverInfo: { icons: [{ src: 'https://mcp.linear.app/icon.png' }] } }),
    )

    expect(icon?.light).toMatch(/^https:\/\/api\.example\.test\/v1\/mcp-icons\/[0-9a-f]{64}\.png$/)
    expect(icon?.dark).toBe(icon?.light)
    const file = icon?.light?.split('/').pop() ?? ''
    expect(await media.read({ pathname: `mcp-icons/${file}` })).toEqual(bytes)
    const row = await rowOf('mcp.linear.app')
    expect(row?.outcome).toBe('server')
    expect(row?.sourceRef).toBe('https://mcp.linear.app/icon.png')
    const server = await database().db.orm.public.McpServer.first({ id: 'srv-linear' })
    expect(server?.iconHost).toBe('mcp.linear.app')
  })

  it('does not bump the server updatedAt when it records the icon host', async () => {
    const before = await database().db.orm.public.McpServer.first({ id: 'srv-linear' })
    const { service } = serviceOf({
      routes: { 'https://mcp.linear.app/icon.png': imageResponse(pngOf(64)) },
    })
    await service.resolve(
      request({ serverInfo: { icons: [{ src: 'https://mcp.linear.app/icon.png' }] } }),
    )
    const after = await database().db.orm.public.McpServer.first({ id: 'srv-linear' })
    expect(after?.updatedAt).toEqual(before?.updatedAt as Date)
  })

  it('keeps separate light and dark variants by theme', async () => {
    const { service } = serviceOf({
      routes: {
        'https://mcp.linear.app/l.png': imageResponse(pngOf(64, '#eee')),
        'https://mcp.linear.app/d.png': imageResponse(pngOf(64, '#111')),
      },
    })

    const icon = await service.resolve(
      request({
        serverInfo: {
          icons: [
            { src: 'https://mcp.linear.app/l.png', theme: 'light' },
            { src: 'https://mcp.linear.app/d.png', theme: 'dark' },
          ],
        },
      }),
    )

    expect(icon?.light).toBeDefined()
    expect(icon?.dark).toBeDefined()
    expect(icon?.light).not.toBe(icon?.dark)
  })

  it('decodes a data uri icon and rasterises an svg one', async () => {
    const { service, calls } = serviceOf({ routes: {} })
    const icon = await service.resolve(
      request({
        serverInfo: {
          icons: [
            {
              src: dataUriOf({
                bytes: new TextEncoder().encode(svgOf()),
                mediaType: 'image/svg+xml',
              }),
              theme: 'light',
            },
            { src: dataUriOf({ bytes: pngOf(48), mediaType: 'image/png' }), theme: 'dark' },
          ],
        },
      }),
    )
    expect(icon?.light).toMatch(/\.png$/)
    expect(icon?.dark).toMatch(/\.png$/)
    expect(calls).toEqual([])
  })

  it('refuses a cross-origin icon and falls back to the brand logo', async () => {
    const { service, calls } = serviceOf({
      apiKey: 'key',
      routes: {
        [CONTEXT_DEV]: () => brandBody([logo('https://cdn.brand.test/l.png')]),
        'https://cdn.brand.test/l.png': imageResponse(pngOf(64)),
        'https://cdn.evil.test/i.png': imageResponse(pngOf(64)),
      },
    })

    const icon = await service.resolve(
      request({ serverInfo: { icons: [{ src: 'https://cdn.evil.test/i.png' }] } }),
    )

    expect(icon?.light).toBeDefined()
    expect(calls).not.toContain('https://cdn.evil.test/i.png')
    expect((await rowOf('mcp.linear.app'))?.outcome).toBe('brand')
  })

  it('falls back to the brand logo when the server icon is an html page', async () => {
    const { service } = serviceOf({
      apiKey: 'key',
      routes: {
        'https://mcp.linear.app/icon.png': new Response('<html></html>', {
          headers: { 'content-type': 'text/html' },
        }),
        [CONTEXT_DEV]: () => brandBody([logo('https://cdn.brand.test/l.png')]),
        'https://cdn.brand.test/l.png': imageResponse(pngOf(64)),
      },
    })

    const icon = await service.resolve(
      request({ serverInfo: { icons: [{ src: 'https://mcp.linear.app/icon.png' }] } }),
    )

    expect(icon?.light).toBeDefined()
    expect((await rowOf('mcp.linear.app'))?.outcome).toBe('brand')
  })

  it('looks the brand up by the registrable domain', async () => {
    const { service, calls } = serviceOf({
      apiKey: 'key',
      routes: { [CONTEXT_DEV]: () => brandBody([]) },
    })
    await service.resolve(request())
    expect(calls).toEqual([CONTEXT_DEV])
  })

  it('stores none when the brand is unknown', async () => {
    const { service } = serviceOf({
      apiKey: 'key',
      routes: {
        [CONTEXT_DEV]: () => Response.json({ error_code: 'PROFILE_NOT_FOUND' }, { status: 400 }),
      },
    })
    expect(await service.resolve(request())).toBeUndefined()
    expect((await rowOf('mcp.linear.app'))?.outcome).toBe('none')
  })

  it('skips Context.dev silently with no key, and the server icon still wins', async () => {
    const { service, calls } = serviceOf({
      routes: {
        'https://mcp.linear.app/icon.png': imageResponse(pngOf(64)),
        [CONTEXT_DEV]: () => brandBody([logo('https://cdn.brand.test/l.png')]),
      },
    })

    const icon = await service.resolve(
      request({ serverInfo: { icons: [{ src: 'https://mcp.linear.app/icon.png' }] } }),
    )

    expect(icon?.light).toBeDefined()
    expect(calls).not.toContain(CONTEXT_DEV)
    expect((await rowOf('mcp.linear.app'))?.outcome).toBe('server')
  })

  it('makes no context.dev call and stores nothing with no key and no usable server icon', async () => {
    const { service, calls } = serviceOf({
      routes: { [CONTEXT_DEV]: () => brandBody([logo('https://cdn.brand.test/l.png')]) },
    })

    expect(await service.resolve(request())).toBeUndefined()
    expect(calls).toEqual([])
    expect(await rowOf('mcp.linear.app')).toBeNull()
  })

  it('reuses a fresh row and resolves again after 30 days', async () => {
    const { service, calls } = serviceOf({
      routes: { 'https://mcp.linear.app/icon.png': imageResponse(pngOf(64)) },
    })
    const withIcon = request({
      serverInfo: { icons: [{ src: 'https://mcp.linear.app/icon.png' }] },
    })

    await service.resolve(withIcon)
    clock = new Date(clock.getTime() + 29 * DAY_MS)
    await service.resolve(withIcon)
    expect(calls).toHaveLength(1)
    clock = new Date(clock.getTime() + 2 * DAY_MS)
    await service.resolve(withIcon)
    expect(calls).toHaveLength(2)
  })

  it('keeps a none row for 7 days only', async () => {
    const { service, calls } = serviceOf({
      apiKey: 'key',
      routes: { [CONTEXT_DEV]: () => brandBody([]) },
    })
    await service.resolve(request())
    clock = new Date(clock.getTime() + 6 * DAY_MS)
    await service.resolve(request())
    expect(calls).toHaveLength(1)
    clock = new Date(clock.getTime() + 2 * DAY_MS)
    await service.resolve(request())
    expect(calls).toHaveLength(2)
  })

  it('resolves again when the server advertises a different icon', async () => {
    const { service, calls } = serviceOf({
      routes: {
        'https://mcp.linear.app/a.png': imageResponse(pngOf(64)),
        'https://mcp.linear.app/b.png': imageResponse(pngOf(64, '#00f')),
      },
    })
    const icons = (name: string) =>
      request({ serverInfo: { icons: [{ src: `https://mcp.linear.app/${name}.png` }] } })

    await service.resolve(icons('a'))
    await service.resolve(icons('b'))

    expect(calls).toEqual(['https://mcp.linear.app/a.png', 'https://mcp.linear.app/b.png'])
  })

  it('stores nothing on a 5xx and keeps the old row', async () => {
    let healthy = true
    const { service } = serviceOf({
      routes: {
        'https://mcp.linear.app/icon.png': () =>
          healthy ? imageResponse(pngOf(64)) : new Response('', { status: 503 }),
      },
    })
    const withIcon = request({
      serverInfo: { icons: [{ src: 'https://mcp.linear.app/icon.png' }] },
    })
    const first = await service.resolve(withIcon)
    clock = new Date(clock.getTime() + 31 * DAY_MS)
    healthy = false

    const second = await service.resolve(withIcon)

    expect(second).toEqual(first)
    expect((await rowOf('mcp.linear.app'))?.resolvedAt).toEqual(new Date('2026-11-30T00:00:00Z'))
  })

  it('stores nothing on a first-time transient failure', async () => {
    const { service } = serviceOf({
      apiKey: 'key',
      routes: { [CONTEXT_DEV]: () => new Response('', { status: 429 }) },
    })
    expect(await service.resolve(request())).toBeUndefined()
    expect(await rowOf('mcp.linear.app')).toBeNull()
  })

  it('rejects a host that resolves to a private address', async () => {
    const { service, calls } = serviceOf({
      routes: { 'https://mcp.linear.app/icon.png': imageResponse(pngOf(64)) },
      resolveHost: async () => ['10.0.0.5'],
    })
    const icon = await service.resolve(
      request({ serverInfo: { icons: [{ src: 'https://mcp.linear.app/icon.png' }] } }),
    )
    expect(icon).toBeUndefined()
    expect(calls).toEqual([])
  })

  it('rejects an icon past the 256 KB cap', async () => {
    const { service } = serviceOf({
      routes: {
        'https://mcp.linear.app/big.png': new Response(new Uint8Array(300 * 1024), {
          headers: { 'content-type': 'image/png' },
        }),
      },
    })
    const icon = await service.resolve(
      request({ serverInfo: { icons: [{ src: 'https://mcp.linear.app/big.png' }] } }),
    )
    expect(icon).toBeUndefined()
  })

  it('follows a same-origin redirect and refuses a cross-origin one', async () => {
    const bytes = pngOf(64)
    const { service, calls } = serviceOf({
      routes: {
        'https://mcp.linear.app/go.png': new Response(null, {
          status: 302,
          headers: { location: '/real.png' },
        }),
        'https://mcp.linear.app/real.png': imageResponse(bytes),
        'https://mcp.linear.app/away.png': new Response(null, {
          status: 302,
          headers: { location: 'https://cdn.evil.test/x.png' },
        }),
      },
    })

    const followed = await service.resolve(
      request({ serverInfo: { icons: [{ src: 'https://mcp.linear.app/go.png' }] } }),
    )
    expect(followed?.light).toBeDefined()

    clock = new Date(clock.getTime() + 31 * DAY_MS)
    const refused = await service.resolve(
      request({ serverInfo: { icons: [{ src: 'https://mcp.linear.app/away.png' }] } }),
    )
    expect(refused).toEqual(followed)
    expect(calls).toContain('https://mcp.linear.app/away.png')
    expect(calls).not.toContain('https://cdn.evil.test/x.png')
  })

  it('sends no credentials with the icon request', async () => {
    const seen: RequestInit[] = []
    const probe = new McpIconService({
      db: database().db,
      media,
      fetch: async (_url, init) => {
        seen.push(init ?? {})
        return imageResponse(pngOf(64))
      },
      brand: new ContextDevClient({ apiKey: undefined, fetch: async () => new Response() }),
      publicUrl: API,
      background: { keepAlive: () => undefined },
      resolveHost: publicResolver,
    })

    await probe.resolve(
      request({ serverInfo: { icons: [{ src: 'https://mcp.linear.app/icon.png' }] } }),
    )

    expect(seen[0]?.credentials).toBe('omit')
    expect(new Headers(seen[0]?.headers).get('authorization')).toBeNull()
    expect(new Headers(seen[0]?.headers).get('cookie')).toBeNull()
    expect(seen[0]?.redirect).toBe('manual')
  })

  it('answers nothing without a host', async () => {
    const { service } = serviceOf({ routes: {} })
    expect(await service.resolve({ name: 'fs', owner: OWNER })).toBeUndefined()
  })

  it('resolves one host once for concurrent callers', async () => {
    const { service, calls } = serviceOf({
      routes: { 'https://mcp.linear.app/icon.png': imageResponse(pngOf(64)) },
    })
    const withIcon = request({
      serverInfo: { icons: [{ src: 'https://mcp.linear.app/icon.png' }] },
    })
    await Promise.all([service.resolve(withIcon), service.resolve(withIcon)])
    expect(calls).toHaveLength(1)
  })

  describe('iconsOfHosts', () => {
    it('reads stored icons in one call and starts a background resolve for a missing host', async () => {
      const { service, calls } = serviceOf({
        apiKey: 'key',
        routes: {
          'https://mcp.linear.app/icon.png': imageResponse(pngOf(64)),
          [CONTEXT_DEV]: () => brandBody([logo('https://cdn.brand.test/l.png')]),
          'https://cdn.brand.test/l.png': imageResponse(pngOf(64)),
        },
      })
      await service.resolve(
        request({ serverInfo: { icons: [{ src: 'https://mcp.linear.app/icon.png' }] } }),
      )

      const icons = await service.iconsOfHosts(['mcp.linear.app', 'mcp.posthog.com'])

      expect([...icons.keys()]).toEqual(['mcp.linear.app'])
      expect(pending).toHaveLength(1)
      await Promise.all(pending)
      expect(calls).toContain(CONTEXT_DEV)
      expect((await rowOf('mcp.posthog.com'))?.outcome).toBe('brand')
    })

    it('does not replace a server icon from the settings list when it goes stale', async () => {
      const { service, calls } = serviceOf({
        apiKey: 'key',
        routes: { 'https://mcp.linear.app/icon.png': imageResponse(pngOf(64)) },
      })
      await service.resolve(
        request({ serverInfo: { icons: [{ src: 'https://mcp.linear.app/icon.png' }] } }),
      )
      clock = new Date(clock.getTime() + 40 * DAY_MS)

      const icons = await service.iconsOfHosts(['mcp.linear.app'])

      expect(icons.get('mcp.linear.app')).toBeDefined()
      expect(pending).toHaveLength(0)
      expect(calls).toHaveLength(1)
    })
  })

  describe('bytesOf', () => {
    it('serves stored bytes from the store and answers nothing for a bad name or a miss', async () => {
      const bytes = pngOf(64)
      const { service } = serviceOf({
        routes: { 'https://mcp.linear.app/icon.png': imageResponse(bytes) },
      })
      const icon = await service.resolve(
        request({ serverInfo: { icons: [{ src: 'https://mcp.linear.app/icon.png' }] } }),
      )
      const file = icon?.light?.split('/').pop() ?? ''

      expect((await service.bytesOf(file))?.mediaType).toBe('image/png')
      expect(await service.bytesOf('../secret.png')).toBeUndefined()
      expect(await service.bytesOf(`${'0'.repeat(64)}.png`)).toBeUndefined()
    })
  })
})
