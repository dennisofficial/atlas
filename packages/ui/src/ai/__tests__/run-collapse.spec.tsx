import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { RunCollapse } from '../run-collapse'

describe('RunCollapse', () => {
  it('renders a button that names the action and reports the run as expanded', () => {
    const html = renderToStaticMarkup(<RunCollapse onCollapse={() => undefined} />)

    expect(html).toContain('type="button"')
    expect(html).toContain('data-slot="run-collapse"')
    expect(html).toContain('aria-expanded="true"')
    expect(html).toContain('Collapse run')
    expect(html).toContain('h-px flex-1 bg-border')
  })
})
