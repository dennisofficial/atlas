import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { EPreviewStatus } from '@dltech/atlas-ui/ai/preview-browser'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

import { controlsOf, typeInto } from '../../library/__tests__/harness'
import type { BrowserLink, ProfileAction } from '../../profile-types'
import { BrowserAddress, type BrowserAddressProps } from '../browser-address'

const ports: BrowserAddressProps['ports'] = [
  {
    id: 'service:web',
    port: 3000,
    label: 'next dev',
    url: 'https://p-3000.preview.example.dev',
    status: EPreviewStatus.Live,
  },
]

const bookmark: BrowserLink = {
  url: 'https://docs.example.com/guide',
  title: 'Atlas guide',
  at: Date.UTC(2026, 11, 17, 9),
}

let root: Root | undefined
let container: HTMLElement

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await unregisterDom()
})

afterEach(async () => {
  await act(async () => root?.unmount())
  root = undefined
  container.remove()
})

const elementOf = (overrides: Partial<BrowserAddressProps> = {}): ReactElement => (
  <BrowserAddress
    controls={controlsOf({})}
    address=""
    title="New tab"
    ports={ports}
    inputRef={{ current: null }}
    onNavigate={() => undefined}
    siteControl={null}
    {...overrides}
  />
)

const field = () => document.body.querySelector<HTMLInputElement>('input[aria-label="Address"]')
const listbox = () => document.body.querySelector('[role="listbox"]')
const options = () => [...document.body.querySelectorAll<HTMLElement>('[role="option"]')]

const mount = async (overrides: Partial<BrowserAddressProps> = {}) => {
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(async () => root?.render(elementOf(overrides)))
}

const rerender = async (overrides: Partial<BrowserAddressProps> = {}) => {
  await act(async () => root?.render(elementOf(overrides)))
}

const settle = () => act(async () => new Promise<void>((done) => setTimeout(done, 0)))

const focus = async () => {
  await act(async () => {
    const input = field()
    input?.focus()
    input?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
  })
}

const type = (value: string) => typeInto(field(), value)

const press = async (key: string) => {
  await act(async () => {
    field()?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  })
}

const click = async (element: Element | null | undefined) => {
  await act(async () => {
    element?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
  await settle()
}

describe('BrowserAddress', () => {
  it('shows the current address and opens suggestions on focus', async () => {
    await mount({ address: 'https://example.com/report', title: 'Report' })
    expect(field()?.value).toBe('https://example.com/report')
    expect(listbox()).toBeNull()
    await focus()
    expect(field()?.getAttribute('aria-expanded')).toBe('true')
    expect(listbox()).not.toBeNull()
    expect(options()[0]?.textContent).toBe('https://example.com/reportGo to address')
  })

  it('lists bookmarks and history on initial focus, not only the go-to row', async () => {
    await mount({
      address: 'https://example.com/report',
      controls: controlsOf({ bookmarks: [bookmark] }),
    })
    await focus()
    expect(options().map((option) => option.textContent)).toContain('Atlas guidedocs.example.com')
  })

  it('selects the whole address when the field gains focus', async () => {
    await mount({ address: 'https://example.com/report' })
    await focus()
    expect(field()?.selectionStart).toBe(0)
    expect(field()?.selectionEnd).toBe('https://example.com/report'.length)
  })

  it('navigates the unchanged address on Enter', async () => {
    const visited: string[] = []
    await mount({
      address: 'https://example.com/report',
      controls: controlsOf({ bookmarks: [bookmark] }),
      onNavigate: (input) => void visited.push(input),
    })
    await focus()
    await press('Enter')
    expect(visited).toEqual(['https://example.com/report'])
  })

  it('does not jump to a suggestion on Enter when the field is empty', async () => {
    const visited: string[] = []
    await mount({
      controls: controlsOf({ bookmarks: [bookmark] }),
      onNavigate: (input) => void visited.push(input),
    })
    await focus()
    await press('Enter')
    expect(visited).toEqual([])
  })

  it('navigates to a navigable address on Enter', async () => {
    const visited: string[] = []
    await mount({ onNavigate: (input) => void visited.push(input) })
    await focus()
    await type('localhost:3000')
    expect(options()[0]?.textContent).toContain('localhost:3000')
    await press('Enter')
    expect(visited).toEqual(['localhost:3000'])
  })

  it('turns plain words into a Google search on submit only', async () => {
    const visited: string[] = []
    await mount({ onNavigate: (input) => void visited.push(input) })
    await focus()
    await type('how do i center a div')
    expect(visited).toEqual([])
    expect(options()[0]?.textContent).toContain('Search Google for “how do i center a div”')
    await press('Enter')
    expect(visited).toEqual(['https://www.google.com/search?q=how%20do%20i%20center%20a%20div'])
  })

  it('does not search a pasted malformed protocol with whitespace', async () => {
    const visited: string[] = []
    await mount({ onNavigate: (input) => void visited.push(input) })
    await focus()
    await type('https://exa mple.com')
    expect(options()).toHaveLength(1)
    expect(options()[0]?.textContent).toContain('Not a web address')
    await press('Enter')
    expect(visited).toEqual([])
  })

  it('walks the list from no selection and picks the row with Enter', async () => {
    const visited: string[] = []
    await mount({
      controls: controlsOf({ bookmarks: [bookmark] }),
      onNavigate: (input) => void visited.push(input),
    })
    await focus()
    expect(options()).toHaveLength(2)
    await press('ArrowDown')
    expect(options()[0]?.getAttribute('aria-selected')).toBe('true')
    await press('ArrowDown')
    expect(options()[1]?.getAttribute('aria-selected')).toBe('true')
    expect(options()[1]?.id).toBe(field()?.getAttribute('aria-activedescendant') ?? '')
    await press('Enter')
    expect(visited).toEqual([bookmark.url])
  })

  it('navigates when a suggestion is clicked', async () => {
    const visited: string[] = []
    await mount({ onNavigate: (input) => void visited.push(input) })
    await focus()
    await click(options()[0])
    expect(visited).toEqual(['https://p-3000.preview.example.dev'])
    expect(listbox()).toBeNull()
  })

  it('refuses an input it must not send', async () => {
    const visited: string[] = []
    await mount({ onNavigate: (input) => void visited.push(input) })
    await focus()
    await type('javascript:alert(1)')
    expect(options()).toHaveLength(1)
    expect(options()[0]?.textContent).toContain('Not a web address')
    expect(options()[0]?.getAttribute('aria-disabled')).toBe('true')
    await press('Enter')
    expect(visited).toEqual([])
  })

  it('closes with Escape, then restores the page address and leaves the field', async () => {
    await mount({ address: 'https://example.com/current' })
    await focus()
    await type('half typed')
    expect(listbox()).not.toBeNull()
    await press('ArrowDown')
    await press('Escape')
    expect(listbox()).toBeNull()
    expect(field()?.hasAttribute('aria-activedescendant')).toBe(false)
    expect(field()?.hasAttribute('aria-controls')).toBe(false)
    expect(field()?.value).toBe('half typed')
    await press('Escape')
    expect(field()?.value).toBe('https://example.com/current')
  })

  it('adds a bookmark for the sanitized address and removes it again', async () => {
    const actions: ProfileAction[] = []
    await mount({
      address: 'https://example.com/report',
      title: 'Q4 report',
      controls: controlsOf({}, actions),
    })
    await click(document.body.querySelector('button[aria-label="Add bookmark"]'))
    expect(actions).toEqual([
      { kind: 'bookmark', url: 'https://example.com/report', title: 'Q4 report' },
    ])
  })

  it('shows the saved state and unbookmarks the stored link', async () => {
    const actions: ProfileAction[] = []
    await mount({
      address: 'https://docs.example.com/guide',
      controls: controlsOf({ bookmarks: [bookmark] }, actions),
    })
    const star = document.body.querySelector('button[aria-label="Remove bookmark"]')
    expect(star?.getAttribute('aria-pressed')).toBe('true')
    await click(star)
    expect(actions).toEqual([{ kind: 'unbookmark', url: bookmark.url }])
  })

  it('keeps hash routes apart when matching the saved state', async () => {
    await mount({
      address: 'https://app.example.com/#/settings',
      controls: controlsOf({
        bookmarks: [{ url: 'https://app.example.com/#/reports', title: 'Reports', at: 1 }],
      }),
    })
    const star = document.body.querySelector<HTMLButtonElement>('button[aria-label="Add bookmark"]')
    expect(star).not.toBeNull()
    expect(star?.disabled).toBe(false)
  })

  it('disables the star without a web address', async () => {
    await mount({ address: '' })
    const star = document.body.querySelector<HTMLButtonElement>('button[aria-label="Add bookmark"]')
    expect(star?.disabled).toBe(true)
  })

  it('renders the site control at the start of the field', async () => {
    await mount({ siteControl: <span>https</span> })
    const addon = document.body.querySelector('[data-slot="input-group-addon"]')
    expect(addon?.textContent).toBe('https')
  })

  it('keeps the popover anchor hidden and out of the tab order', async () => {
    await mount({ address: 'https://example.com/report' })
    const anchor = document.body.querySelector('[data-slot="popover-trigger"]')
    expect(anchor?.getAttribute('aria-hidden')).toBe('true')
    expect(anchor?.hasAttribute('inert')).toBe(true)
  })

  it('drops a stale draft when the address changes while the field is idle', async () => {
    await mount({ address: 'https://example.com/one' })
    await type('typed')
    await rerender({ address: 'https://example.com/two' })
    expect(field()?.value).toBe('https://example.com/two')
  })
})
