import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { EBrand } from '#components/brand-mark'

import { ESubagentRowStatus, SubagentRow } from '../subagent-row'

const base = {
  title: 'Move all ubuntu-latest jobs to runbox',
  agentType: 'builder',
  elapsed: '17m 6s',
} as const

describe('SubagentRow', () => {
  it('shows the title, model, agent type and elapsed on one row', () => {
    const html = renderToStaticMarkup(
      <SubagentRow
        {...base}
        status={ESubagentRowStatus.Done}
        model={{ brand: EBrand.Anthropic, label: 'Opus 5.5' }}
      />,
    )

    expect(html).toContain('Move all ubuntu-latest jobs to runbox')
    expect(html).toContain('Opus 5.5')
    expect(html).toContain('builder')
    expect(html).toContain('17m 6s')
    expect(html).toContain('text-success')
  })

  it('shows a files summary and a muted detail line', () => {
    const html = renderToStaticMarkup(
      <SubagentRow
        {...base}
        status={ESubagentRowStatus.Done}
        files={{ count: 11, added: 58, removed: 60 }}
        detail={{ text: 'Opened PR #3612.', error: false, live: false }}
      />,
    )

    expect(html).toContain('11 files')
    expect(html).toContain('+58')
    expect(html).toContain('\u221260')
    expect(html).toContain('Opened PR #3612.')
    expect(html).toContain('pl-6')
  })

  it('renders the detail line in destructive when the row failed', () => {
    const html = renderToStaticMarkup(
      <SubagentRow
        {...base}
        status={ESubagentRowStatus.Failed}
        detail={{ text: 'Typecheck failed', error: true, live: false }}
      />,
    )

    expect(html).toContain('text-destructive')
    expect(html).toContain('Typecheck failed')
  })

  it('pulses the detail line while the row runs', () => {
    const html = renderToStaticMarkup(
      <SubagentRow
        {...base}
        status={ESubagentRowStatus.Running}
        detail={{ text: 'Reading a file', error: false, live: true }}
      />,
    )

    expect(html).toContain('animate-pulse')
    expect(html).toContain('animate-spin')
  })

  it('omits the detail line when there is none', () => {
    const html = renderToStaticMarkup(<SubagentRow {...base} status={ESubagentRowStatus.Stopped} />)

    expect(html).not.toContain('pl-6')
  })

  it('is a button when it opens an agent and a plain element otherwise', () => {
    const open = renderToStaticMarkup(
      <SubagentRow {...base} status={ESubagentRowStatus.Done} onOpen={() => undefined} />,
    )
    const inert = renderToStaticMarkup(<SubagentRow {...base} status={ESubagentRowStatus.Done} />)

    expect(open).toContain('<button')
    expect(inert).not.toContain('<button')
  })

  it('carries the scroll-target id on its outer element', () => {
    const html = renderToStaticMarkup(
      <SubagentRow {...base} status={ESubagentRowStatus.Done} id="agent-spawn-thr_child" />,
    )

    expect(html).toContain('id="agent-spawn-thr_child"')
  })
})
