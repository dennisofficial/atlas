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
  it('shows the header and keeps the rows mounted but hidden when settled and collapsed', () => {
    const html = renderToStaticMarkup(
      <SubagentGroup {...props} running={false}>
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

  it('reveals the rows when open', () => {
    const html = renderToStaticMarkup(
      <SubagentGroup {...props} running={false} defaultOpen>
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

  it('keeps the header on one line and hides the counts before the title and span', () => {
    const html = renderToStaticMarkup(
      <SubagentGroup {...props} running={false}>
        {body}
      </SubagentGroup>,
    )

    expect(html).toContain('@container')
    expect(html).toContain('whitespace-nowrap text-sm')
    expect(html).toContain(
      'hidden shrink-0 whitespace-nowrap text-xs text-muted-foreground @min-[24rem]:inline',
    )
    expect(html).toContain('ml-auto shrink-0 whitespace-nowrap')
  })
})

describe('SubagentGroup auto-open', () => {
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

  const rowsHidden = (container: Element) =>
    container.querySelector('[data-slot="subagent-group-rows"]')?.hasAttribute('hidden') ?? null

  const click = (element: Element | null) =>
    act(async () => {
      element?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })

  it('opens while a member runs and collapses once all settle', async () => {
    const view = await mount(
      <SubagentGroup {...props} running>
        {body}
      </SubagentGroup>,
    )
    expect(header(view.container)?.getAttribute('aria-expanded')).toBe('true')
    expect(rowsHidden(view.container)).toBe(false)

    await view.render(
      <SubagentGroup {...props} running={false}>
        {body}
      </SubagentGroup>,
    )
    expect(header(view.container)?.getAttribute('aria-expanded')).toBe('false')
    expect(rowsHidden(view.container)).toBe(true)
  })

  it('keeps the operator choice over the running state', async () => {
    const view = await mount(
      <SubagentGroup {...props} running>
        {body}
      </SubagentGroup>,
    )
    await click(header(view.container))
    expect(header(view.container)?.getAttribute('aria-expanded')).toBe('false')

    await view.render(
      <SubagentGroup {...props} running={false}>
        {body}
      </SubagentGroup>,
    )
    expect(header(view.container)?.getAttribute('aria-expanded')).toBe('false')

    await view.render(
      <SubagentGroup {...props} running>
        {body}
      </SubagentGroup>,
    )
    expect(header(view.container)?.getAttribute('aria-expanded')).toBe('false')
    expect(rowsHidden(view.container)).toBe(true)
  })

  it('lets the operator open a settled group and keeps it open', async () => {
    const view = await mount(
      <SubagentGroup {...props} running={false}>
        {body}
      </SubagentGroup>,
    )
    await click(header(view.container))
    expect(header(view.container)?.getAttribute('aria-expanded')).toBe('true')

    await view.render(
      <SubagentGroup {...props} running={false}>
        {body}
      </SubagentGroup>,
    )
    expect(header(view.container)?.getAttribute('aria-expanded')).toBe('true')
    expect(rowsHidden(view.container)).toBe(false)
  })
})
