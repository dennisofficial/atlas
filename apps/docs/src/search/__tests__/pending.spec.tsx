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
let handler: (input: RequestInfo | URL) => Promise<Response>

function setValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  setter?.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

async function settle(times = 10) {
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

beforeAll(() => {
  GlobalRegistrator.register()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  globalThis.fetch = ((input: RequestInfo | URL) => handler(input)) as unknown as typeof fetch
})

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

beforeEach(() => {
  resetSearchCache()
  resetIndex()
  handler = async () => new Response(JSON.stringify(REMOTE), { status: 200 })
})

afterEach(async () => {
  if (root !== null) await act(async () => root?.unmount())
  root = null
  container?.remove()
  container = null
})

const options = () => container?.querySelectorAll('a[role="option"]').length ?? -1

describe('SearchPanel pending and error states', () => {
  test('shows loading and hides the stale task list while the index loads', async () => {
    let release: (value: Response) => void = () => undefined
    handler = () =>
      new Promise<Response>((resolve) => {
        release = resolve
      })
    await mount(<Directory tasks={TASKS} />)
    expect(container?.textContent).toContain('Connect GitHub')
    const input = container?.querySelector('input') as HTMLInputElement
    await act(async () => setValue(input, 'routine'))
    await settle()
    expect(container?.textContent).toContain('Searching')
    expect(container?.textContent).not.toContain('Connect GitHub')
    expect(options()).toBe(0)
    await act(async () => release(new Response(JSON.stringify(REMOTE), { status: 200 })))
    await settle()
    expect(container?.textContent).toContain('Set up a routine')
    expect(container?.textContent).not.toContain('Searching')
  })

  test('shows a retry after a failed fetch and recovers when it succeeds', async () => {
    let first = true
    handler = () => {
      if (first) {
        first = false
        return Promise.reject(new Error('offline'))
      }
      return Promise.resolve(new Response(JSON.stringify(REMOTE), { status: 200 }))
    }
    await mount(<Directory tasks={TASKS} />)
    const input = container?.querySelector('input') as HTMLInputElement
    await act(async () => setValue(input, 'billing'))
    await settle()
    expect(container?.textContent).toContain('Search is unavailable')
    expect(options()).toBe(0)
    const retry = [...(container?.querySelectorAll('button') ?? [])].find(
      (button) => button.textContent === 'Retry',
    )
    expect(retry).toBeDefined()
    await act(async () => retry?.click())
    await settle()
    expect(container?.textContent).not.toContain('Search is unavailable')
    expect(container?.textContent).toContain('Manage billing')
  })
})
