import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { GuideRelated, GuideRelatedCard } from '../guide-related'

describe('GuideRelatedCard', () => {
  it('links to the page it names', () => {
    const html = renderToStaticMarkup(
      <GuideRelatedCard href="/sdk/tools" title="Define a tool" description="Typed functions." />,
    )

    expect(html).toContain('href="/sdk/tools"')
    expect(html).toContain('Define a tool')
    expect(html).toContain('Typed functions.')
  })

  it('draws an icon when it is given one', () => {
    const html = renderToStaticMarkup(
      <GuideRelatedCard href="/cloud" title="Create a project" icon={() => <svg />} />,
    )

    expect(html).toContain('<svg')
  })
})

describe('GuideRelated', () => {
  it('shows a title and lays its cards out', () => {
    const html = renderToStaticMarkup(
      <GuideRelated title="Next steps">
        <GuideRelatedCard href="/sdk" title="Install" />
      </GuideRelated>,
    )

    expect(html).toContain('Next steps')
    expect(html).toContain('href="/sdk"')
    expect(html).toContain('sm:grid-cols-2')
  })

  it('works without a title', () => {
    const html = renderToStaticMarkup(
      <GuideRelated>
        <GuideRelatedCard href="/sdk" title="Install" />
      </GuideRelated>,
    )

    expect(html).not.toContain('<h2')
  })
})
