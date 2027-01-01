import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { MessageResponse } from '@dltech/atlas-ui/ai/message-response'

import { KpiMarkdownProvider } from '../kpi-markdown-provider'

const body = JSON.stringify({
  label: 'CI time on a PR',
  unit: 'min',
  better: 'lower',
  target: 5,
  points: [
    { at: '2026-12-31', value: 7.1 },
    { at: '2027-01-01', value: 6.7 },
  ],
})

const replyOf = (args: { markdown: string; streaming?: boolean }) =>
  renderToStaticMarkup(
    <KpiMarkdownProvider>
      <MessageResponse isAnimating={args.streaming === true}>{args.markdown}</MessageResponse>
    </KpiMarkdownProvider>,
  )

describe('KpiMarkdownProvider', () => {
  it('draws a kpi fence with the change read from its points', () => {
    const html = replyOf({ markdown: `\`\`\`kpi\n${body}\n\`\`\`` })

    expect(html).toContain('data-slot="kpi-card"')
    expect(html).toContain('↓ 0.4 better')
    expect(html).toContain('target ≤ 5')
  })

  it('waits on a body that is still streaming', () => {
    const html = replyOf({
      markdown: `\`\`\`kpi\n[${body}, {"label":"Flaky`,
      streaming: true,
    })

    expect(html.split('data-slot="kpi"').length - 1).toBe(2)
    expect(html).toContain('aria-busy="true"')
  })

  it('leaves an unreadable body as code', () => {
    const html = replyOf({ markdown: '```kpi\n{"label":"x"}\n```' })

    expect(html).toContain('data-slot="code-block"')
  })
})
