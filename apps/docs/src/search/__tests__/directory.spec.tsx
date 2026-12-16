import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { act } from 'react'
import { Directory } from '../directory'
import { resetSearchCache } from '../loader'
import { resetIndex } from '../shared'
import type { SearchEntry } from '../types'
import { TASKS } from './fixtures'

const REMOTE: SearchEntry[] = [
  ...TASKS,
  {
    url: '/cloud/routines',
    product: 'Atlas Cloud',
    title: 'Set up a routine',
    excerpt: 'Point a routine at a schedule and let it run on its own.',
    keywords: ['routine', 'schedule', 'recurring', 'cron'],
  },
]

let root: { render: (node: React.ReactElement) => void; unmount: () => void } | null = null
let container: HTMLElement | null = null

function setValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  setter?.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

async function settle(times = 4) {
  for (let index = 0; index < times; index++) {
    await act(async () => {
      await Promise.resolve()
    })
  }
}

async function mount(node: React.ReactElement) {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  document.body.append(host)
  container = host
  root = createRoot(host)
  await act(async () => root?.render(node))
}

const calls: string[] = []

beforeAll(() => {
  GlobalRegistrator.register()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    if (String(input).endsWith('.bin')) return new Response(null, { status: 404 })
    calls.push(String(input))
    return new Response(JSON.stringify(REMOTE), { status: 200 })
  }) as typeof fetch
})

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

beforeEach(() => {
  calls.length = 0
  resetSearchCache()
  resetIndex()
})

afterEach(async () => {
  if (root !== null) await act(async () => root?.unmount())
  root = null
  container?.remove()
  container = null
})

describe('Directory', () => {
  test('asks the question and lists every task before searching', async () => {
    await mount(<Directory tasks={TASKS} />)
    expect(container?.textContent).toContain('What do you want to do?')
    expect(container?.textContent).toContain('Connect GitHub')
    expect(container?.textContent).toContain('Run the example')
    expect(calls).toEqual([])
  })

  test('labels the field and exposes it as a combobox', async () => {
    await mount(<Directory tasks={TASKS} />)
    const input = container?.querySelector('input')
    expect(input?.getAttribute('aria-label')).toBe('Find a task')
    expect(input?.getAttribute('role')).toBe('combobox')
  })

  test('loads search.json once and searches the whole site', async () => {
    await mount(<Directory tasks={TASKS} />)
    const input = container?.querySelector('input') as HTMLInputElement
    await act(async () => setValue(input, 'routine'))
    await settle()
    expect(calls).toEqual(['/search.json'])
    expect(container?.textContent).toContain('Set up a routine')
    await act(async () => setValue(input, 'github'))
    await settle()
    expect(calls).toEqual(['/search.json'])
    expect(container?.textContent).toContain('Connect GitHub')
  })

  test('shows an empty state that clears the query', async () => {
    await mount(<Directory tasks={TASKS} />)
    const input = container?.querySelector('input') as HTMLInputElement
    await act(async () => setValue(input, 'zzzqqq'))
    await settle()
    expect(container?.textContent).toContain('No results for')
    const clear = [...(container?.querySelectorAll('button') ?? [])].find(
      (button) => button.textContent === 'Show all tasks',
    )
    await act(async () => clear?.click())
    expect(input.value).toBe('')
    expect(container?.textContent).toContain('Connect GitHub')
  })

  test('moves the selection with the arrow keys', async () => {
    await mount(<Directory tasks={TASKS} />)
    const input = container?.querySelector('input') as HTMLInputElement
    await act(async () => setValue(input, 'agent'))
    await settle()
    expect(input.getAttribute('aria-activedescendant')).toBe('directory-result-0')
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    })
    expect(input.getAttribute('aria-activedescendant')).toBe('directory-result-1')
  })

  test('clears the query on Escape', async () => {
    await mount(<Directory tasks={TASKS} />)
    const input = container?.querySelector('input') as HTMLInputElement
    await act(async () => setValue(input, 'agent'))
    await settle()
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(input.value).toBe('')
  })

  test('every result links to its page', async () => {
    await mount(<Directory tasks={TASKS} />)
    const hrefs = [...(container?.querySelectorAll('a') ?? [])].map((anchor) =>
      anchor.getAttribute('href'),
    )
    expect(hrefs).toEqual(TASKS.map((entry) => entry.url))
  })
})
