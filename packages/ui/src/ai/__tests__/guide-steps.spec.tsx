import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { GuideSteps } from '../guide-steps'

describe('GuideSteps', () => {
  it('numbers each heading with a counter', () => {
    const html = renderToStaticMarkup(
      <GuideSteps>
        <h3>Connect GitHub</h3>
        <p>Sign in.</p>
      </GuideSteps>,
    )

    expect(html).toContain('data-slot="guide-steps"')
    expect(html).toContain('[counter-reset:guide-step]')
    expect(html).toContain('content-[counter(guide-step)]')
    expect(html).toContain('[counter-increment:guide-step]')
  })

  it('indents the step body beside the number', () => {
    const html = renderToStaticMarkup(
      <GuideSteps>
        <h3>Send a task</h3>
        <p>Describe the change.</p>
      </GuideSteps>,
    )

    expect(html).toContain('[&amp;&gt;:not(:is(h2,h3))]:ps-12')
  })

  it('keeps the content it is given in order', () => {
    const html = renderToStaticMarkup(
      <GuideSteps>
        <h3>First</h3>
        <p>Body one</p>
        <h3>Second</h3>
        <p>Body two</p>
      </GuideSteps>,
    )

    expect(html).toContain('<h3>First</h3><p>Body one</p><h3>Second</h3><p>Body two</p>')
  })
})
