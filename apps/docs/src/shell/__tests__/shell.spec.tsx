import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, afterEach, beforeAll, describe, expect, mock, test } from 'bun:test'
import { act } from 'react'
import type { Section } from '../../navigation'
import type { ShellPage, ShellTocItem } from '../types'
import { productHref, productOf } from '../products'
let Reader: typeof import('../reader').Reader

const sections: Section<ShellPage>[] = [
  {
    title: 'Get started',
    groups: [
      {
        pages: [
          { url: '/sdk', title: 'Overview', description: 'Start here.', product: 'Agent SDK' },
        ],
      },
    ],
  },
  {
    title: 'Build agents',
    groups: [
      {
        topic: 'Events',
        pages: [
          {
            url: '/sdk/streaming',
            title: 'Streaming',
            description: 'Stream events.',
            product: 'Agent SDK',
          },
        ],
      },
      {
        topic: 'Core components',
        pages: [
          {
            url: '/sdk/models',
            title: 'Models',
            label: 'Choose a model',
            description: 'Pick a model.',
            product: 'Agent SDK',
          },
        ],
      },
    ],
  },
]

async function filterPages(value: string) {
  const input = document.querySelector<HTMLInputElement>('input[aria-label="Filter pages"]')
  if (!input) throw new Error('Missing filter')
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  return input
}

const toc: ShellTocItem[] = [
  { url: '#first', title: 'First section', depth: 2 },
  { url: '#nested', title: 'Nested section', depth: 3 },
]

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}

let root: { render: (node: React.ReactElement) => void; unmount: () => void } | null = null

async function mount(node: React.ReactElement) {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => root?.render(node))
}

const link = (selector: string) => document.querySelector(selector) as HTMLAnchorElement | null
const text = () => document.body.textContent ?? ''

beforeAll(async () => {
  GlobalRegistrator.register({ url: 'http://localhost/' })
  Reader = (await import('../reader')).Reader
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  mock.restore()
  await GlobalRegistrator.unregister()
})

afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

describe('productOf', () => {
  test('maps a pathname to its product', () => {
    expect(productOf('/cloud')).toBe('Atlas Cloud')
    expect(productOf('/cloud/projects')).toBe('Atlas Cloud')
    expect(productOf('/sdk')).toBe('Agent SDK')
    expect(productOf('/sdk/streaming')).toBe('Agent SDK')
    expect(productOf('/')).toBeNull()
    expect(productOf(null)).toBeNull()
  })

  test('maps a product to its root path', () => {
    expect(productHref('Agent SDK')).toBe('/sdk')
    expect(productHref('Atlas Cloud')).toBe('/cloud')
  })
})

describe('Header', () => {
  test('marks the active product and renders the search', async () => {
    mock.module('next/navigation', () => ({ usePathname: () => '/sdk/streaming' }))
    const { Header } = await import('../header')
    await mount(<Header />)

    const sdk = link('a[href="/sdk"]')
    expect(sdk?.getAttribute('aria-current')).toBe('page')
    expect(text()).toContain('Atlas Cloud')
    expect(text()).toContain('Search docs')
    expect(link('a[href="/cloud"]')?.getAttribute('aria-current')).toBeNull()
  })
})

describe('Reader', () => {
  test('renders breadcrumb, heading, description and markdown link', async () => {
    await mount(
      <Reader sections={sections} current="/sdk/streaming" toc={toc}>
        <p>Body content</p>
      </Reader>,
    )

    expect(document.querySelector('h1')?.textContent).toBe('Streaming')
    expect(text()).toContain('Agent SDK')
    expect(text()).toContain('Body content')
    expect(link('a[href="/sdk/streaming.md"]')?.textContent).toContain('Markdown')
  })

  test('links every page and marks the current one', async () => {
    await mount(
      <Reader sections={sections} current="/sdk/streaming" toc={toc}>
        <p>Body content</p>
      </Reader>,
    )

    const current = link('a[href="/sdk/streaming"][aria-current="page"]')
    expect(current?.textContent).toBe('Streaming')
    expect(link('a[href="/sdk"]')?.textContent).toBe('Overview')
    expect(link('a[href="/sdk/models"]')?.textContent).toBe('Choose a model')
    const topics = document.querySelectorAll<HTMLButtonElement>('aside button[aria-expanded]')
    expect([...topics].map((button) => button.getAttribute('aria-expanded'))).toEqual([
      'true',
      'false',
    ])
    await act(async () => topics[1]?.click())
    expect(topics[1]?.getAttribute('aria-expanded')).toBe('true')
    await act(async () => topics[0]?.click())
    expect(topics[0]?.getAttribute('aria-expanded')).toBe('false')
  })

  test('filters collapsed pages by label, topic and section and clears on Escape', async () => {
    await mount(
      <Reader sections={sections} current="/sdk/streaming" toc={toc}>
        Body
      </Reader>,
    )
    const results = () => document.querySelector('[aria-label="Filtered pages"]')?.textContent
    const input = await filterPages('  CHOOSE  ')
    expect(results()).toContain('Choose a model')
    expect(results()).not.toContain('Streaming')
    await filterPages('core components')
    expect(results()).toContain('Choose a model')
    await filterPages('build agents')
    expect(results()).toContain('Streaming')
    expect(results()).toContain('Choose a model')
    expect(results()).not.toContain('Overview')
    await filterPages('nothing here')
    expect(results()).toContain('No matching pages')
    await act(async () =>
      document.querySelector<HTMLButtonElement>('[aria-label="Clear filter"]')?.click(),
    )
    expect(input.value).toBe('')
    expect(document.activeElement).toBe(input)
    await filterPages('events')
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(input.value).toBe('')
    expect(results()).toBeUndefined()
    expect(document.querySelector('aside [aria-expanded="true"]')?.textContent).toBe('Events')
  })

  test('opens Pages without focusing the filter and closes after choosing a guide', async () => {
    await mount(
      <Reader sections={sections} current="/sdk" toc={toc}>
        Body
      </Reader>,
    )
    const trigger = [...document.querySelectorAll('button')].find(
      (item) => item.textContent === 'Pages',
    )
    await act(async () => trigger?.click())
    expect(document.activeElement?.textContent).toBe('Pages')
    const anchor = link('[role="dialog"] a[href="/sdk"]')
    anchor?.addEventListener('click', (event) => event.preventDefault())
    await act(async () => anchor?.click())
    expect(trigger?.getAttribute('aria-expanded')).toBe('false')
  })

  test('renders the table of contents with anchors', async () => {
    await mount(
      <Reader sections={sections} current="/sdk/streaming" toc={toc}>
        <p>Body content</p>
      </Reader>,
    )

    expect(link('a[href="#first"]')?.textContent).toBe('First section')
    expect(link('a[href="#nested"]')?.textContent).toBe('Nested section')
  })

  test('closes the mobile contents sheet when a section is selected', async () => {
    await mount(
      <Reader sections={sections} current="/sdk" toc={toc}>
        <h2 id="first">Section</h2>
      </Reader>,
    )
    const trigger = [...document.querySelectorAll('button')].find(
      (item) => item.textContent === 'On this page',
    )
    await act(async () => trigger?.click())
    expect(trigger?.getAttribute('aria-expanded')).toBe('true')
    const anchor = link('[role="dialog"] a[href="#first"]')
    expect(anchor).not.toBeNull()
    await act(async () => anchor?.click())
    expect(trigger?.getAttribute('aria-expanded')).toBe('false')
  })

  test('renders previous and next page links', async () => {
    await mount(
      <Reader sections={sections} current="/sdk/streaming" toc={toc}>
        <p>Body content</p>
      </Reader>,
    )

    const nav = document.querySelector('nav[aria-label="Pages"]')
    expect(nav?.textContent).toContain('Previous')
    expect(nav?.textContent).toContain('Overview')
    expect(nav?.textContent).toContain('Next')
    expect(nav?.textContent).toContain('Models')
  })

  test('omits the previous link on the first page', async () => {
    await mount(
      <Reader sections={sections} current="/sdk" toc={toc}>
        <p>Body content</p>
      </Reader>,
    )

    const nav = document.querySelector('nav[aria-label="Pages"]')
    expect(nav?.textContent).not.toContain('Previous')
    expect(nav?.textContent).toContain('Next')
    expect(link('a[href="/sdk/README.md"]')).not.toBeNull()
  })
})
