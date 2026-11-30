import { describe, expect, it } from 'bun:test'

import {
  brandLogoPickOf,
  EMcpIconFreshness,
  EMcpIconOutcome,
  iconFreshness,
  iconHostOf,
  serverIconCandidatesOf,
  type BrandLogo,
} from '..'

const DAY_MS = 24 * 60 * 60 * 1000

describe('iconHostOf', () => {
  it('takes the lowercase host of an http server url', () => {
    expect(iconHostOf({ url: 'https://MCP.Linear.app/sse' })).toBe('mcp.linear.app')
  })

  it('answers nothing for localhost, an ip literal or a name without a dot', () => {
    for (const url of [
      'http://localhost:3000/mcp',
      'http://app.localhost/mcp',
      'http://127.0.0.1/mcp',
      'http://192.168.1.5:8080/mcp',
      'https://[::1]/mcp',
      'https://[2001:db8::1]/mcp',
      'http://intranet/mcp',
    ]) {
      expect(iconHostOf({ url })).toBeUndefined()
    }
  })

  it('does not fall back to the website when the http server url is not public', () => {
    expect(
      iconHostOf({
        url: 'http://localhost:3000/mcp',
        serverInfo: { websiteUrl: 'https://linear.app' },
      }),
    ).toBeUndefined()
  })

  it('answers nothing for a website on localhost or an ip literal', () => {
    for (const websiteUrl of ['https://localhost', 'https://10.0.0.1', 'https://[::1]']) {
      expect(iconHostOf({ serverInfo: { websiteUrl } })).toBeUndefined()
    }
  })

  it('falls back to the https website of the server', () => {
    expect(iconHostOf({ serverInfo: { websiteUrl: 'https://Example.com/docs' } })).toBe(
      'example.com',
    )
    expect(iconHostOf({ url: 'ftp://x.test', serverInfo: { websiteUrl: 'https://a.test' } })).toBe(
      'a.test',
    )
  })

  it('answers nothing for a missing, malformed or non-https website', () => {
    expect(iconHostOf({})).toBeUndefined()
    expect(iconHostOf({ url: 'not a url' })).toBeUndefined()
    expect(iconHostOf({ serverInfo: { websiteUrl: 'http://example.com' } })).toBeUndefined()
    expect(iconHostOf({ serverInfo: { websiteUrl: 'javascript:alert(1)' } })).toBeUndefined()
  })
})

describe('serverIconCandidatesOf', () => {
  const serverUrl = 'https://mcp.linear.app/sse'

  it('keeps only same-origin https icons and data images when the server has an origin', () => {
    const candidates = serverIconCandidatesOf({
      serverUrl,
      serverInfo: {
        icons: [
          { src: 'https://mcp.linear.app/icon.png' },
          { src: 'https://cdn.linear.app/icon.png' },
          { src: 'http://mcp.linear.app/icon.png' },
          { src: 'https://mcp.linear.app:8443/icon.png' },
          { src: 'data:image/png;base64,AAAA' },
          { src: 'data:text/html;base64,AAAA' },
          { src: 'javascript:alert(1)' },
        ],
      },
    })
    expect(candidates.light.map((icon) => icon.src)).toEqual([
      'https://mcp.linear.app/icon.png',
      'data:image/png;base64,AAAA',
    ])
  })

  it('accepts an https icon only on the website host when the server has no origin', () => {
    const candidates = serverIconCandidatesOf({
      serverInfo: {
        websiteUrl: 'https://example.com',
        icons: [
          { src: 'https://example.com/a.png' },
          { src: 'https://other.example.com/a.png' },
          { src: 'https://evil.test/a.png' },
        ],
      },
    })
    expect(candidates.light.map((icon) => icon.src)).toEqual(['https://example.com/a.png'])
  })

  it('refuses every icon of a stdio server with no website', () => {
    const candidates = serverIconCandidatesOf({
      serverInfo: {
        icons: [{ src: 'https://example.com/a.png' }, { src: 'data:image/webp;base64,AA' }],
      },
    })
    expect(candidates.light).toEqual([])
    expect(candidates.dark).toEqual([])
  })

  it('never accepts a data uri from a server with no origin', () => {
    const candidates = serverIconCandidatesOf({
      serverInfo: {
        websiteUrl: 'https://example.com',
        icons: [{ src: 'data:image/png;base64,AAAA' }, { src: 'https://example.com/a.png' }],
      },
    })
    expect(candidates.light.map((icon) => icon.src)).toEqual(['https://example.com/a.png'])
  })

  it('requires the website port to match as well as the host', () => {
    const candidates = serverIconCandidatesOf({
      serverInfo: {
        websiteUrl: 'https://example.com:8443/docs',
        icons: [
          { src: 'https://example.com/a.png' },
          { src: 'https://example.com:9443/a.png' },
          { src: 'https://example.com:8443/a.png' },
        ],
      },
    })
    expect(candidates.light.map((icon) => icon.src)).toEqual(['https://example.com:8443/a.png'])
  })

  it('treats a non-http server url as having no origin', () => {
    const candidates = serverIconCandidatesOf({
      serverUrl: 'ftp://example.com/x',
      serverInfo: { icons: [{ src: 'data:image/png;base64,AAAA' }] },
    })
    expect(candidates.light).toEqual([])
  })

  it('sorts raster before svg and then by distance from 64 px', () => {
    const candidates = serverIconCandidatesOf({
      serverUrl,
      serverInfo: {
        icons: [
          { src: 'https://mcp.linear.app/a.svg', mimeType: 'image/svg+xml', sizes: ['64x64'] },
          { src: 'https://mcp.linear.app/b.png', sizes: ['512x512'] },
          { src: 'https://mcp.linear.app/c.png', sizes: ['48x48'] },
          { src: 'https://mcp.linear.app/d.png', sizes: ['any'] },
          { src: 'https://mcp.linear.app/e.png' },
          { src: 'https://mcp.linear.app/f.png', sizes: ['32x32', '96x96'] },
        ],
      },
    })
    expect(candidates.light.map((icon) => icon.src.split('/').pop())).toEqual([
      'c.png',
      'f.png',
      'b.png',
      'e.png',
      'a.svg',
      'd.png',
    ])
  })

  it('routes by theme and sends an unthemed icon to both', () => {
    const candidates = serverIconCandidatesOf({
      serverUrl,
      serverInfo: {
        icons: [
          { src: 'https://mcp.linear.app/light.png', theme: 'light' },
          { src: 'https://mcp.linear.app/dark.png', theme: 'dark' },
          { src: 'https://mcp.linear.app/both.png' },
        ],
      },
    })
    expect(candidates.light.map((icon) => icon.src.split('/').pop())).toEqual([
      'light.png',
      'both.png',
    ])
    expect(candidates.dark.map((icon) => icon.src.split('/').pop())).toEqual([
      'dark.png',
      'both.png',
    ])
  })

  it('answers empty lists without serverInfo', () => {
    expect(serverIconCandidatesOf({ serverInfo: undefined, serverUrl })).toEqual({
      light: [],
      dark: [],
    })
  })
})

const logo = (args: {
  url: string
  type?: BrandLogo['type']
  mode?: BrandLogo['mode']
  ratio?: number
}): BrandLogo => ({
  url: args.url,
  type: args.type ?? 'icon',
  mode: args.mode ?? 'light',
  resolution: { aspect_ratio: args.ratio ?? 1 },
})

describe('brandLogoPickOf', () => {
  it('maps mode light to the light slot, as the Context.dev docs define it', () => {
    expect(
      brandLogoPickOf([
        logo({ url: 'https://l.test/light.png', mode: 'light' }),
        logo({ url: 'https://l.test/dark.png', mode: 'dark' }),
      ]),
    ).toEqual({ light: 'https://l.test/light.png', dark: 'https://l.test/dark.png' })
  })

  it('uses an opaque-background logo for both slots', () => {
    expect(
      brandLogoPickOf([logo({ url: 'https://l.test/o.png', mode: 'has_opaque_background' })]),
    ).toEqual({ light: 'https://l.test/o.png', dark: 'https://l.test/o.png' })
  })

  it('prefers an icon over a square logo and an exact mode over an opaque one', () => {
    expect(
      brandLogoPickOf([
        logo({ url: 'https://l.test/logo.png', type: 'logo', ratio: 1 }),
        logo({ url: 'https://l.test/opaque.png', mode: 'has_opaque_background' }),
        logo({ url: 'https://l.test/icon.png' }),
      ]),
    ).toEqual({ light: 'https://l.test/icon.png', dark: 'https://l.test/opaque.png' })
  })

  it('takes a near-square logo and never a wide wordmark', () => {
    expect(
      brandLogoPickOf([
        logo({ url: 'https://l.test/wide.png', type: 'logo', ratio: 4 }),
        logo({ url: 'https://l.test/square.png', type: 'logo', ratio: 1.2 }),
      ]),
    ).toEqual({ light: 'https://l.test/square.png' })
    expect(
      brandLogoPickOf([logo({ url: 'https://l.test/wide.png', type: 'logo', ratio: 3 })]),
    ).toEqual({})
  })

  it('answers nothing for no logos', () => {
    expect(brandLogoPickOf([])).toEqual({})
  })
})

describe('iconFreshness', () => {
  const resolvedAt = new Date('2026-11-01T00:00:00Z')
  const after = (days: number) => new Date(resolvedAt.getTime() + days * DAY_MS)

  it('keeps a found icon for 30 days', () => {
    for (const outcome of [EMcpIconOutcome.Server, EMcpIconOutcome.Brand]) {
      expect(iconFreshness({ resolvedAt, outcome, now: after(29) })).toBe(EMcpIconFreshness.Fresh)
      expect(iconFreshness({ resolvedAt, outcome, now: after(30) })).toBe(EMcpIconFreshness.Stale)
    }
  })

  it('keeps a miss for 7 days', () => {
    const outcome = EMcpIconOutcome.None
    expect(iconFreshness({ resolvedAt, outcome, now: after(6) })).toBe(EMcpIconFreshness.Fresh)
    expect(iconFreshness({ resolvedAt, outcome, now: after(7) })).toBe(EMcpIconFreshness.Stale)
  })
})
