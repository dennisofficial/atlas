import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { BrowserCard, EBrowserActionState } from '../browser-card'

const actions = [
  { id: 'call-1', label: 'Clicked', state: EBrowserActionState.Done },
  { id: 'call-2', label: 'Typed', state: EBrowserActionState.Done },
  { id: 'call-3', label: 'Pressed a key', state: EBrowserActionState.Running },
] as const

describe('BrowserCard', () => {
  it('draws the host, every action and a spinner while one is running', () => {
    const html = renderToStaticMarkup(
      <BrowserCard title="dashboard.stripe.com" actions={actions} open />,
    )

    expect(html).toContain('data-slot="browser-card"')
    expect(html).toContain('dashboard.stripe.com')
    expect(html).toContain('Pressed a key')
    expect(html).toContain('animate-spin')
    expect(html).toContain('data-status="running"')
    expect(html).toContain('trace-collapsible-trigger')
  })

  it('keeps the host visible and hides the rows when collapsed', () => {
    const html = renderToStaticMarkup(
      <BrowserCard title="dashboard.stripe.com" actions={actions} open={false} />,
    )

    expect(html).toContain('dashboard.stripe.com')
    expect(html).toContain('Pressed a key')
    expect(html).not.toContain('Clicked')
  })

  it('marks a failed action in the error colour and inherits it to the header', () => {
    const html = renderToStaticMarkup(
      <BrowserCard
        title="Browser"
        open
        actions={[
          { id: 'call-1', label: 'Clicked', state: EBrowserActionState.Done },
          { id: 'call-2', label: 'Typed', state: EBrowserActionState.Failed },
        ]}
      />,
    )

    expect(html).toContain('text-destructive')
    expect(html).toContain('data-status="error"')
    expect(html).not.toContain('animate-spin')
  })
})
