import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { Subagent } from '../subagent'

describe('Subagent with a files summary', () => {
  it('shows the files an ended sub-agent changed', () => {
    const html = renderToStaticMarkup(
      <Subagent
        name="explore (find X)"
        elapsed="2m 51s"
        files={{ count: 7, added: 484, removed: 328 }}
      />,
    )

    expect(html).toContain('Ran the explore (find X) agent')
    expect(html).toContain('2m 51s')
    expect(html).toContain('files-changed')
    expect(html).toContain('7 files')
    expect(html).toContain('+484')
    expect(html).toContain('\u2212328')
  })

  it('shows no summary while the sub-agent runs', () => {
    const html = renderToStaticMarkup(
      <Subagent
        name="explore (find X)"
        running
        elapsed="12s"
        files={{ count: 7, added: 484, removed: 328 }}
      />,
    )

    expect(html).toContain('Running the explore (find X) agent')
    expect(html).not.toContain('files-changed')
  })
})
