import { describe, expect, it } from 'bun:test'

import { MAX_SERVER_ICONS, serverInfoOf } from '../server-info'

describe('serverInfoOf', () => {
  it('keeps the name, title, website and valid icons', () => {
    expect(
      serverInfoOf({
        serverInfo: {
          name: 'linear',
          title: 'Linear',
          version: '1',
          websiteUrl: 'https://linear.app',
          icons: [
            {
              src: 'https://linear.app/icon.png',
              mimeType: 'image/png',
              sizes: ['48x48'],
              theme: 'dark',
            },
          ],
        },
      }),
    ).toEqual({
      name: 'linear',
      title: 'Linear',
      websiteUrl: 'https://linear.app',
      icons: [
        {
          src: 'https://linear.app/icon.png',
          mimeType: 'image/png',
          sizes: ['48x48'],
          theme: 'dark',
        },
      ],
    })
  })

  it('returns undefined without an initialize result or a serverInfo', () => {
    expect(serverInfoOf(undefined)).toBeUndefined()
    expect(serverInfoOf({ protocolVersion: '2025-06-18' })).toBeUndefined()
    expect(serverInfoOf({ serverInfo: 'linear' })).toBeUndefined()
  })

  it('drops an icon without a string src and keeps the rest', () => {
    const info = serverInfoOf({
      serverInfo: {
        name: 's',
        icons: [{ mimeType: 'image/png' }, { src: 7 }, null, 'x', { src: 'https://s.test/a.png' }],
      },
    })
    expect(info?.icons).toEqual([{ src: 'https://s.test/a.png' }])
  })

  it('drops an invalid mimeType, sizes or theme but keeps the icon', () => {
    const info = serverInfoOf({
      serverInfo: {
        icons: [{ src: 'https://s.test/a.png', mimeType: 3, sizes: ['48x48', 9], theme: 'blue' }],
      },
    })
    expect(info).toEqual({ icons: [{ src: 'https://s.test/a.png' }] })
  })

  it('ignores a field of the wrong type without dropping the server', () => {
    expect(
      serverInfoOf({ serverInfo: { name: 4, title: 'T', websiteUrl: {}, icons: 'x' } }),
    ).toEqual({ title: 'T' })
  })

  it('caps the icon list', () => {
    const icons = Array.from({ length: 20 }, (_, index) => ({ src: `https://s.test/${index}.png` }))
    expect(serverInfoOf({ serverInfo: { icons } })?.icons).toHaveLength(MAX_SERVER_ICONS)
  })

  it('reads the 2026-07-28 location when serverInfo is absent', () => {
    expect(
      serverInfoOf({
        _meta: {
          'io.modelcontextprotocol/serverInfo': {
            name: 'paper',
            icons: [{ src: 'data:image/png;base64,AAAA' }],
          },
        },
      }),
    ).toEqual({ name: 'paper', icons: [{ src: 'data:image/png;base64,AAAA' }] })
  })

  it('prefers serverInfo over the meta location', () => {
    expect(
      serverInfoOf({
        serverInfo: { name: 'a' },
        _meta: { 'io.modelcontextprotocol/serverInfo': { name: 'b' } },
      }),
    ).toEqual({ name: 'a' })
  })
})
