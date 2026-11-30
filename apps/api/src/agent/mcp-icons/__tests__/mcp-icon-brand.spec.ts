import { describe, expect, it } from 'bun:test'

import { imageResponse, pngOf } from './icon-fixtures'
import { brandBody, CONTEXT_DEV, logo, request, useIconRig } from './icon-rig'

describe('McpIconService brand fallback', () => {
  const { serviceOf, rowOf } = useIconRig()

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
})
