import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { McpServerMark } from '../mcp-server-mark'

const render = (props: Parameters<typeof McpServerMark>[0]) =>
  renderToStaticMarkup(<McpServerMark {...props} />)

describe('McpServerMark', () => {
  it('draws the light and dark variants, each hidden in the other theme', () => {
    const html = render({
      server: 'linear',
      icon: { light: 'https://i.test/l.png', dark: 'https://i.test/d.png' },
    })

    expect(html).toContain('src="https://i.test/l.png"')
    expect(html).toContain('src="https://i.test/d.png"')
    expect(html).toContain('dark:hidden')
    expect(html).toContain('hidden dark:block')
    expect(html).toContain('alt=""')
    expect(html).toContain('loading="lazy"')
    expect(html).toContain('decoding="async"')
  })

  it('shows a dark-only icon in both themes', () => {
    const html = render({ server: 'paper', icon: { dark: 'https://i.test/p.png' } })

    expect(html.match(/src="https:\/\/i\.test\/p\.png"/g)).toHaveLength(1)
    expect(html).not.toContain('dark:hidden')
  })

  it('draws no edge ring unless the icon is flagged', () => {
    const html = render({
      server: 'linear',
      icon: { light: 'https://i.test/l.png', dark: 'https://i.test/d.png' },
    })

    expect(html).not.toContain('ring-1')
    expect(html).toContain('rounded-[4px]')
  })

  it('draws a ring visible only in dark for a dark edge', () => {
    const html = render({
      server: 'linear',
      icon: { light: 'https://i.test/l.png', darkEdge: true },
    })

    expect(html).toMatch(/data-edge="dark" class="[^"]*ring-border\/60 hidden dark:block"/)
    expect(html).not.toContain('data-edge="light"')
  })

  it('draws a ring visible only in light for a light edge', () => {
    const html = render({
      server: 'notion',
      icon: { dark: 'https://i.test/n.png', lightEdge: true },
    })

    expect(html).toMatch(/data-edge="light" class="[^"]*ring-border\/60 dark:hidden"/)
    expect(html).not.toContain('data-edge="dark"')
  })

  it('draws both rings when both themes are flagged', () => {
    const html = render({
      server: 'x',
      icon: { light: 'https://i.test/x.png', lightEdge: true, darkEdge: true },
    })

    expect(html).toContain('data-edge="light"')
    expect(html).toContain('data-edge="dark"')
  })

  it('shows the first letter without an icon', () => {
    const html = render({ server: 'wispr-flow' })

    expect(html).toContain('>W<')
    expect(html).not.toContain('<img')
    expect(html).toContain('bg-muted')
    expect(html).not.toContain('ring-1')
    expect(html).not.toContain('--mcp-hue')
  })

  it('shows the letter when the icon has no url', () => {
    expect(render({ server: 'x', icon: {} })).toContain('>X<')
  })
})
