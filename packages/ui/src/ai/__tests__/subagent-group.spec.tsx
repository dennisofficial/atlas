import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { EBrand } from '#components/brand-mark'

import { SubagentGroup, type SubagentGroupProps } from '../subagent-group'

const marks: SubagentGroupProps['marks'] = [
  { key: 'a', brand: EBrand.Anthropic, monogram: 'O', running: false },
  { key: 'b', monogram: 'G', running: false },
]

const props = {
  title: '2 sub-agents',
  counts: '2 done',
  span: '9m 40s',
  marks,
} as const

const body = (
  <>
    <p>first row body</p>
    <p>second row body</p>
  </>
)

describe('SubagentGroup markup', () => {
  it('shows the header and keeps the rows mounted but hidden when collapsed', () => {
    const html = renderToStaticMarkup(
      <SubagentGroup {...props} running={false} defaultOpen={false}>
        {body}
      </SubagentGroup>,
    )

    expect(html).toContain('2 sub-agents')
    expect(html).toContain('2 done')
    expect(html).toContain('9m 40s')
    expect(html).toContain('aria-expanded="false"')
    expect(html).toContain('first row body')
    expect(html).toContain('hidden=""')
  })

  it('reveals the rows by default', () => {
    const html = renderToStaticMarkup(
      <SubagentGroup {...props} running={false}>
        {body}
      </SubagentGroup>,
    )

    expect(html).toContain('aria-expanded="true"')
    expect(html).toContain('first row body')
    expect(html).not.toContain('hidden=""')
  })

  it('shows at most five model tiles and folds the rest into a count tile', () => {
    const many: SubagentGroupProps['marks'] = Array.from({ length: 9 }, (_, index) => ({
      key: `mark-${index}`,
      monogram: 'x',
      running: false,
    }))
    const html = renderToStaticMarkup(
      <SubagentGroup {...props} marks={many} running={false}>
        {body}
      </SubagentGroup>,
    )

    expect((html.match(/rounded-md bg-muted/g) ?? []).length).toBe(6)
    expect(html).toContain('+4')
  })

  it('takes a tile cap from the caller', () => {
    const many: SubagentGroupProps['marks'] = Array.from({ length: 4 }, (_, index) => ({
      key: `mark-${index}`,
      monogram: 'x',
      running: false,
    }))
    const html = renderToStaticMarkup(
      <SubagentGroup {...props} marks={many} running={false} tileCap={2}>
        {body}
      </SubagentGroup>,
    )

    expect((html.match(/rounded-md bg-muted/g) ?? []).length).toBe(3)
    expect(html).toContain('+2')
  })

  it('shows the counts at every width, beside a state mark, and keeps the header on one line', () => {
    const html = renderToStaticMarkup(
      <SubagentGroup {...props} running={false}>
        {body}
      </SubagentGroup>,
    )

    expect(html).toContain('@container')
    expect(html).toContain('whitespace-nowrap text-sm')
    expect(html).toContain('shrink-0 whitespace-nowrap text-xs text-muted-foreground')
    expect(html).not.toContain('@min-[24rem]:inline')
    expect(html).toContain('aria-label="done"')
    expect(html).toContain('ml-auto shrink-0 whitespace-nowrap')
  })

  it('marks a running card with a spinner and a failed one with the failure mark', () => {
    const running = renderToStaticMarkup(
      <SubagentGroup {...props} running>
        {body}
      </SubagentGroup>,
    )
    const failed = renderToStaticMarkup(
      <SubagentGroup {...props} running={false} failed>
        {body}
      </SubagentGroup>,
    )

    expect(running).toContain('aria-label="running"')
    expect(running).toContain('animate-spin')
    expect(failed).toContain('aria-label="failed"')
    expect(failed).toContain('text-destructive')
  })

  it('marks a stopped card with the stop mark instead of the check', () => {
    const html = renderToStaticMarkup(
      <SubagentGroup {...props} running={false} stopped>
        {body}
      </SubagentGroup>,
    )

    expect(html).toContain('aria-label="stopped"')
    expect(html).not.toContain('aria-label="done"')
  })

  it('draws a terminal tile for a shell member', () => {
    const html = renderToStaticMarkup(
      <SubagentGroup
        {...props}
        marks={[{ key: 'sh', monogram: '', running: true, terminal: true }]}
        running
      >
        {body}
      </SubagentGroup>,
    )

    expect(html).toContain('lucide-terminal')
  })
})

describe('SubagentGroup disclosure', () => {
  beforeAll(() => {
    GlobalRegistrator.register()
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  })

  afterAll(async () => {
    await GlobalRegistrator.unregister()
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  const mount = async (element: ReactElement) => {
    const { createRoot } = await import('react-dom/client')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => root.render(element))
    return {
      container,
      render: async (next: ReactElement) => {
        await act(async () => root.render(next))
      },
    }
  }

  const header = (container: Element) =>
    container.querySelector('button[aria-expanded]') as HTMLButtonElement | null

  const expanded = (container: Element) => header(container)?.getAttribute('aria-expanded')

  const rowsHidden = (container: Element) =>
    container.querySelector('[data-slot="subagent-group-rows"]')?.hasAttribute('hidden') ?? null

  const click = (element: Element | null) =>
    act(async () => {
      element?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })

  const one = {
    ...props,
    title: 'Prototype admin state pages',
    counts: '1 running',
    marks: [{ key: 'a', brand: EBrand.OpenAI, monogram: 'G', running: true }],
  }

  it('opens a card of one while its member runs', async () => {
    const view = await mount(
      <SubagentGroup {...one} running>
        {body}
      </SubagentGroup>,
    )

    expect(expanded(view.container)).toBe('true')
    expect(rowsHidden(view.container)).toBe(false)
  })

  it('opens a settled group, as a reloaded thread draws it', async () => {
    const view = await mount(
      <SubagentGroup {...props} running={false}>
        {body}
      </SubagentGroup>,
    )

    expect(expanded(view.container)).toBe('true')
    expect(rowsHidden(view.container)).toBe(false)
  })

  it('stays open when every member settles', async () => {
    const view = await mount(
      <SubagentGroup {...props} running>
        {body}
      </SubagentGroup>,
    )
    await view.render(
      <SubagentGroup {...props} running={false}>
        {body}
      </SubagentGroup>,
    )

    expect(expanded(view.container)).toBe('true')
    expect(rowsHidden(view.container)).toBe(false)
  })

  it('keeps the operator collapse across new state', async () => {
    const view = await mount(
      <SubagentGroup {...props} running>
        {body}
      </SubagentGroup>,
    )
    await click(header(view.container))
    expect(expanded(view.container)).toBe('false')

    await view.render(
      <SubagentGroup {...props} running={false}>
        {body}
      </SubagentGroup>,
    )
    expect(expanded(view.container)).toBe('false')

    await view.render(
      <SubagentGroup {...props} running>
        {body}
      </SubagentGroup>,
    )
    expect(expanded(view.container)).toBe('false')
    expect(rowsHidden(view.container)).toBe(true)
  })

  it('follows a held open state and reports each toggle', async () => {
    const changes: boolean[] = []
    const handleOpenChange = (open: boolean) => changes.push(open)
    const view = await mount(
      <SubagentGroup {...props} running open={false} onOpenChange={handleOpenChange}>
        {body}
      </SubagentGroup>,
    )
    expect(expanded(view.container)).toBe('false')

    await click(header(view.container))
    expect(changes).toEqual([true])
    expect(expanded(view.container)).toBe('false')

    await view.render(
      <SubagentGroup {...props} running open onOpenChange={handleOpenChange}>
        {body}
      </SubagentGroup>,
    )
    expect(expanded(view.container)).toBe('true')
    expect(rowsHidden(view.container)).toBe(false)
  })
})
