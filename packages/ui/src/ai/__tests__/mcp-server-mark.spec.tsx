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

  it('shows the first letter without an icon', () => {
    const html = render({ server: 'wispr-flow' })

    expect(html).toContain('>W<')
    expect(html).not.toContain('<img')
    expect(html).toContain('bg-muted')
    expect(html).not.toContain('--mcp-hue')
  })

  it('shows the letter when the icon has no url', () => {
    expect(render({ server: 'x', icon: {} })).toContain('>X<')
  })
})
