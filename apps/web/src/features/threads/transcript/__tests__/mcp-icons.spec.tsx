import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { McpIconsProvider, TranscriptMcpMark } from '../mcp-icons'

const LINEAR = {
  light: 'https://api.test/v1/mcp-icons/l.png',
  dark: 'https://api.test/v1/mcp-icons/d.png',
}

const render = (server: string, icons: Map<string, typeof LINEAR>) =>
  renderToStaticMarkup(
    <McpIconsProvider icons={icons}>
      <TranscriptMcpMark server={server} />
    </McpIconsProvider>,
  )

describe('TranscriptMcpMark', () => {
  it('draws the icon the session roster has for the server', () => {
    const html = render('linear', new Map([['linear', LINEAR]]))

    expect(html).toContain('src="https://api.test/v1/mcp-icons/l.png"')
    expect(html).toContain('src="https://api.test/v1/mcp-icons/d.png"')
  })

  it('falls back to the letter for a server the roster has no icon for', () => {
    const html = render('github', new Map([['linear', LINEAR]]))

    expect(html).toContain('>G<')
    expect(html).not.toContain('<img')
  })

  it('falls back to the letter outside a provider', () => {
    expect(renderToStaticMarkup(<TranscriptMcpMark server="paper" />)).toContain('>P<')
  })
})
