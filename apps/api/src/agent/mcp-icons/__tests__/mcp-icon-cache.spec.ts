import { describe, expect, it } from 'bun:test'

import { imageResponse, pngOf } from './icon-fixtures'
import { brandBody, CONTEXT_DEV, DAY_MS, logo, request, useIconRig } from './icon-rig'

describe('McpIconService cache and transient failures', () => {
  const rig = useIconRig()
  const { serviceOf, rowOf } = rig

  it('reuses a fresh row and resolves again after 30 days', async () => {
    const { service, calls } = serviceOf({
      routes: { 'https://mcp.linear.app/icon.png': imageResponse(pngOf(64)) },
    })
    const withIcon = request({
      serverInfo: { icons: [{ src: 'https://mcp.linear.app/icon.png' }] },
    })

    await service.resolve(withIcon)
    rig.advance(29 * DAY_MS)
    await service.resolve(withIcon)
    expect(calls).toHaveLength(1)
    rig.advance(2 * DAY_MS)
    await service.resolve(withIcon)
    expect(calls).toHaveLength(2)
  })

  it('keeps a none row for 7 days only', async () => {
    const { service, calls } = serviceOf({
      apiKey: 'key',
      routes: { [CONTEXT_DEV]: () => brandBody([]) },
    })
    await service.resolve(request())
    rig.advance(6 * DAY_MS)
    await service.resolve(request())
    expect(calls).toHaveLength(1)
    rig.advance(2 * DAY_MS)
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
    rig.advance(31 * DAY_MS)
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
      expect(rig.pending()).toHaveLength(1)
      await Promise.all(rig.pending())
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
      rig.advance(40 * DAY_MS)

      const icons = await service.iconsOfHosts(['mcp.linear.app'])

      expect(icons.get('mcp.linear.app')).toBeDefined()
      expect(rig.pending()).toHaveLength(0)
      expect(calls).toHaveLength(1)
    })
  })
})
