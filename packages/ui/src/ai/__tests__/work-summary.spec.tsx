import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { WorkSummary, workSummaryTitle } from '../work-summary'

describe('workSummaryTitle', () => {
  it('uses the past tense when finished and the present while running', () => {
    expect(workSummaryTitle({ duration: '33m', running: false })).toBe('Worked for 33m')
    expect(workSummaryTitle({ duration: '33m', running: true })).toBe('Working for 33m')
  })
})

describe('WorkSummary', () => {
  it('renders a finished summary collapsed with its actions', () => {
    const html = renderToStaticMarkup(
      <WorkSummary duration="33m" summary="Read 6 files, searched the code 3 times">
        <span>child step</span>
      </WorkSummary>,
    )

    expect(html).toContain('Worked for 33m')
    expect(html).toContain('Read 6 files, searched the code 3 times')
    expect(html).toContain('trace-collapsible-trigger')
    expect(html).not.toContain(' data-status="')
    expect(html).not.toContain('child step')
    expect(html).toContain('data-slot="work-summary"')
    expect(html).toContain('rounded-[1.125rem]')
    expect(html).toContain('bg-foreground/[0.03]')
  })

  it('opens and shows the running status while running', () => {
    const html = renderToStaticMarkup(
      <WorkSummary duration="2m" running live="Running bun test packages/client">
        <span>child step</span>
      </WorkSummary>,
    )

    expect(html).toContain('Working for 2m')
    expect(html).toContain('Running bun test packages/client')
    expect(html).toContain('data-status="running"')
    expect(html).toContain('child step')
    expect(html).toContain('has-[[aria-expanded=true]]:rounded-xl')
    expect(html).toContain('has-[[aria-expanded=true]]:grid-cols-[minmax(0,auto)_0fr]')
  })

  it('animates the expand to full width instead of snapping', () => {
    const html = renderToStaticMarkup(
      <WorkSummary duration="2m" running>
        <span>child step</span>
      </WorkSummary>,
    )

    expect(html).toContain('grid-cols-[minmax(0,auto)_1fr]')
    expect(html).toContain('transition-[grid-template-columns]')
    expect(html).toContain('transition-[border-radius]')
    expect(html).toContain('contain-inline-size')
  })

  it('shows the hint over the live line while running', () => {
    const html = renderToStaticMarkup(
      <WorkSummary
        duration="2m"
        running
        live="Running bun test"
        hint="Waiting for the sandbox to start"
      >
        <span>child step</span>
      </WorkSummary>,
    )

    expect(html).toContain('Waiting for the sandbox to start')
    expect(html).not.toContain('Running bun test')
  })

  it('ignores the hint once the work finished', () => {
    const html = renderToStaticMarkup(
      <WorkSummary duration="2m" summary="Read 3 files" hint="Waiting for the sandbox to start">
        <span>child step</span>
      </WorkSummary>,
    )

    expect(html).toContain('Read 3 files')
    expect(html).not.toContain('Waiting for the sandbox to start')
  })

  it('honours defaultOpen over the running default', () => {
    const html = renderToStaticMarkup(
      <WorkSummary duration="33m" defaultOpen>
        <span>child step</span>
      </WorkSummary>,
    )

    expect(html).toContain('child step')
  })

  it('renders no empty panel while running with no steps yet', () => {
    const html = renderToStaticMarkup(
      <WorkSummary duration="2s" running summary="">
        {[]}
      </WorkSummary>,
    )

    expect(html).toContain('Working for 2s')
    expect(html).not.toContain('trace-collapsible-content')
    expect(html).not.toContain('aria-expanded="')
  })

  it('draws the failure count at the right edge of the row', () => {
    const html = renderToStaticMarkup(
      <WorkSummary duration="1m" summary="Changed 3 files" failures={2}>
        <span>child step</span>
      </WorkSummary>,
    )

    expect(html).toContain('aria-label="2 failed"')
    expect(html).toContain('text-destructive')
    expect(html).toContain('>2<')
  })

  it('draws no failure marker when nothing failed', () => {
    const html = renderToStaticMarkup(
      <WorkSummary duration="1m" summary="Changed 3 files" failures={0}>
        <span>child step</span>
      </WorkSummary>,
    )

    expect(html).not.toContain('failed')
  })

  it('pulls tool rows out by their hover inset so their icons align with the other steps', () => {
    const html = renderToStaticMarkup(
      <WorkSummary duration="2m" running>
        <span>child step</span>
      </WorkSummary>,
    )

    expect(html).toContain('**:data-[slot=tool-line]:-ml-2')
  })

  it('spaces every step by the tool row inset alone, with no extra gap', () => {
    const html = renderToStaticMarkup(
      <WorkSummary duration="2m" running>
        <span>child step</span>
      </WorkSummary>,
    )

    expect(html).not.toContain('flex flex-col gap-2 contain-inline-size')
    expect(html).toContain('*:not-has-[&gt;[data-slot=tool-line]]:py-1.5')
  })
})
