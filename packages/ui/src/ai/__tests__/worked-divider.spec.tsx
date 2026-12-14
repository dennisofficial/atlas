import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { WorkedDivider } from '../worked-divider'

const noop = () => undefined

describe('WorkedDivider', () => {
  it('renders one closed button with the label and the files summary', () => {
    const html = renderToStaticMarkup(
      <WorkedDivider
        label="Worked for 2m 50s"
        files={{ count: 10, added: 184, removed: 37 }}
        open={false}
        onToggle={noop}
      />,
    )

    expect(html).toContain('type="button"')
    expect(html).toContain('aria-expanded="false"')
    expect(html).toContain('Worked for 2m 50s')
    expect(html).toContain('10 files')
    expect(html).toContain('+184')
    expect(html).toContain('\u221237')
    expect(html).toContain('h-px w-full bg-border')
  })

  it('renders the label it is given for a stopped or continued span', () => {
    const stopped = renderToStaticMarkup(
      <WorkedDivider label="You stopped after 40s" open={false} onToggle={noop} />,
    )
    const continued = renderToStaticMarkup(
      <WorkedDivider label="Continued for 1m 12s" open={false} onToggle={noop} />,
    )

    expect(stopped).toContain('You stopped after 40s')
    expect(continued).toContain('Continued for 1m 12s')
  })

  it('reports expanded when open', () => {
    const html = renderToStaticMarkup(<WorkedDivider label="Worked for 9s" open onToggle={noop} />)

    expect(html).toContain('aria-expanded="true"')
  })

  it('omits the summary without files', () => {
    const html = renderToStaticMarkup(
      <WorkedDivider label="Worked for 9s" open={false} onToggle={noop} />,
    )

    expect(html).not.toContain('files-changed')
  })

  it('writes a single file in the singular and keeps zero counts', () => {
    const html = renderToStaticMarkup(
      <WorkedDivider
        label="Worked for 9s"
        files={{ count: 1, added: 3, removed: 0 }}
        open={false}
        onToggle={noop}
      />,
    )

    expect(html).toContain('1 file<')
    expect(html).toContain('+3')
    expect(html).toContain('\u22120')
  })
})
