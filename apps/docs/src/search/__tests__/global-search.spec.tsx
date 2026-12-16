import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { act } from 'react'
import { resetSearchCache } from '../loader'
import { resetIndex } from '../shared'
import { TASKS } from './fixtures'

let root: { render: (node: React.ReactElement) => void; unmount: () => void } | null = null
const calls: string[] = []

async function settle(times = 4) {
  for (let index = 0; index < times; index++) {
    await act(async () => {
      await Promise.resolve()
    })
  }
}

async function mount() {
  const { createRoot } = await import('react-dom/client')
  const { GlobalSearch } = await import('../global-search')
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => root?.render(<GlobalSearch />))
}

async function pressShortcut() {
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))
  })
  await settle()
}

const dialogInput = () =>
  document.querySelector('input[aria-label="Search all documentation"]') as HTMLInputElement | null

beforeAll(() => {
  GlobalRegistrator.register()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    calls.push(String(input))
    return new Response(JSON.stringify(TASKS), { status: 200 })
  }) as unknown as typeof fetch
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
  document.body.innerHTML = ''
})

describe('GlobalSearch', () => {
  test('shows a plain-language trigger anywhere in the header', async () => {
    await mount()
    const trigger = document.querySelector('[aria-label="Search docs"]')
    expect(trigger).not.toBeNull()
    expect(trigger?.textContent).toContain('Search docs')
  })

  test('opens the dialog from Cmd or Ctrl K', async () => {
    await mount()
    expect(dialogInput()).toBeNull()
    await pressShortcut()
    expect(dialogInput()).not.toBeNull()
  })

  test('focuses the field and names the dialog for a screen reader', async () => {
    await mount()
    await pressShortcut()
    expect(document.activeElement).toBe(dialogInput())
    expect(document.body.textContent).toContain('Search all documentation')
  })

  test('closes on Escape', async () => {
    await mount()
    await pressShortcut()
    await act(async () => {
      dialogInput()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    await settle()
    expect(dialogInput()).toBeNull()
  })

  test('offers quickstarts before a query and results after one', async () => {
    await mount()
    await pressShortcut()
    expect(document.body.textContent).toContain('Quickstarts')
    const input = dialogInput() as HTMLInputElement
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    await act(async () => {
      setter?.call(input, 'billing')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await settle()
    expect(document.body.textContent).toContain('Search results')
    expect(document.body.textContent).toContain('Manage billing')
  })

  test('lists real quickstart pages before a query instead of an empty group', async () => {
    await mount()
    await pressShortcut()
    const hrefs = [...document.querySelectorAll('a[role="option"]')].map((anchor) =>
      anchor.getAttribute('href'),
    )
    expect(hrefs).toContain('/cloud')
    expect(hrefs).toContain('/sdk/getting-started')
    expect(hrefs).toContain('/sdk/reference')
  })

  test('shows a single close button for touch users', async () => {
    await mount()
    await pressShortcut()
    const closeButtons = document.querySelectorAll('[data-slot="dialog-close"]')
    expect(closeButtons.length).toBe(1)
    expect(closeButtons[0]?.textContent).toContain('Close')
  })

  test('reuses the loaded index when the dialog reopens', async () => {
    await mount()
    await pressShortcut()
    const afterOpen = calls.length
    expect(afterOpen).toBeGreaterThan(0)
    await act(async () => {
      dialogInput()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    await settle()
    expect(dialogInput()).toBeNull()
    await pressShortcut()
    expect(dialogInput()).not.toBeNull()
    expect(calls.length).toBe(afterOpen)
  })
})
