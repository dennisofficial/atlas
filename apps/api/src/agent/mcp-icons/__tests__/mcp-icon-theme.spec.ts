import { createHash } from 'node:crypto'
import { describe, expect, it } from 'bun:test'

import { imageResponse, pngOf } from './icon-fixtures'
import { request, useIconRig } from './icon-rig'

const HOST = 'mcp.linear.app'

const fileOf = (url: string | undefined): string => url?.split('/').pop() ?? ''

const askWith = (icons: { src: string; theme?: 'light' | 'dark' }[]) =>
  request({ serverInfo: { icons } })

describe('McpIconService contrast theming', () => {
  const rig = useIconRig()
  const { serviceOf, rowOf } = rig

  it('flags the dark edge of a black icon and fills both slots', async () => {
    const { service } = serviceOf({
      routes: { 'https://mcp.linear.app/i.png': imageResponse(pngOf(64, '#000')) },
    })

    const icon = await service.resolve(askWith([{ src: 'https://mcp.linear.app/i.png' }]))

    expect(icon?.dark).toBe(icon?.light)
    expect(icon?.darkEdge).toBe(true)
    expect(icon?.lightEdge).toBeUndefined()
    const row = await rowOf(HOST)
    expect(row?.themedAt).toEqual(new Date('2026-11-30T00:00:00Z'))
    expect(row?.darkEdge).toBe(true)
    expect(row?.lightEdge).toBe(false)
  })

  it('sets no flag for an icon that stands out on both pages', async () => {
    const { service } = serviceOf({
      routes: { 'https://mcp.linear.app/i.png': imageResponse(pngOf(64, '#3c5adc')) },
    })

    const icon = await service.resolve(askWith([{ src: 'https://mcp.linear.app/i.png' }]))

    expect(icon?.lightEdge).toBeUndefined()
    expect(icon?.darkEdge).toBeUndefined()
  })

  it('uses the other variant where the own one would blend in', async () => {
    const white = pngOf(64, '#fff')
    const blue = pngOf(64, '#3c5adc')
    const { service } = serviceOf({
      routes: {
        'https://mcp.linear.app/l.png': imageResponse(white),
        'https://mcp.linear.app/d.png': imageResponse(blue),
      },
    })

    const icon = await service.resolve(
      askWith([
        { src: 'https://mcp.linear.app/l.png', theme: 'light' },
        { src: 'https://mcp.linear.app/d.png', theme: 'dark' },
      ]),
    )

    const blueFile = `${createHash('sha256').update(blue).digest('hex')}.png`
    expect(fileOf(icon?.light)).toBe(blueFile)
    expect(fileOf(icon?.dark)).toBe(blueFile)
    expect(icon?.lightEdge).toBeUndefined()
    expect(icon?.darkEdge).toBeUndefined()
  })

  it('measures a legacy row from the stored files, once per host, without a vendor call', async () => {
    const black = pngOf(64, '#000')
    const file = `${createHash('sha256').update(black).digest('hex')}.png`
    await rig.media().put({ pathname: `mcp-icons/${file}`, bytes: black, mediaType: 'image/png' })
    const { database, pending } = rig
    await database().db.orm.public.McpIcon.create({
      host: HOST,
      outcome: 'server',
      sourceRef: 'https://mcp.linear.app/i.png',
      lightFile: file,
      darkFile: null,
      resolvedAt: new Date('2026-11-29T00:00:00Z'),
    })
    const { service, calls } = serviceOf({ routes: {} })

    const before = await service.resolve(askWith([{ src: 'https://mcp.linear.app/i.png' }]))
    await service.iconsOfHosts([HOST])
    await service.iconsOfHosts([HOST])

    expect(before).toEqual({ light: expect.stringContaining(file) })
    expect(pending()).toHaveLength(1)
    await Promise.all(pending())
    const after = await service.iconsOfHosts([HOST])
    expect(after.get(HOST)).toEqual({
      light: expect.stringContaining(file),
      dark: expect.stringContaining(file),
      darkEdge: true,
    })
    expect((await rowOf(HOST))?.themedAt).toEqual(new Date('2026-11-30T00:00:00Z'))
    expect(calls).toHaveLength(0)
  })
})
