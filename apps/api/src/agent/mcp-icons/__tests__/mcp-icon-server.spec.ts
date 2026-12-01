import { describe, expect, it } from 'bun:test'

import { ContextDevClient } from '../context-dev'
import { EIconMediaType } from '../icon-files'
import { McpIconService } from '../mcp-icon-service'
import { dataUriOf, imageResponse, pngOf, publicResolver, svgOf } from './icon-fixtures'
import { API, DAY_MS, OWNER, request, useIconRig } from './icon-rig'

describe('McpIconService server icons', () => {
  const rig = useIconRig()
  const { database, serviceOf, rowOf } = rig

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
    expect(await rig.media().read({ pathname: `mcp-icons/${file}` })).toEqual(bytes)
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

    rig.advance(31 * DAY_MS)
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
      media: rig.media(),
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

      expect((await service.bytesOf(file))?.mediaType).toBe(EIconMediaType.Png)
      expect(await service.bytesOf('../secret.png')).toBeUndefined()
      expect(await service.bytesOf(`${'0'.repeat(64)}.png`)).toBeUndefined()
    })
  })
})
