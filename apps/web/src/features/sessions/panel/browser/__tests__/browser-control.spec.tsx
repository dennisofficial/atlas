import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

import { resetBrowserActivityFeed } from '@/features/desktop/browser-activity'

import { BrowserControl } from '../browser-control'

const ID = 'pane:s1:tab-1'
const OTHER = 'pane:s1:tab-2'

const listeners = new Set<(raw: unknown) => void>()
let requests: Array<{ id: string; human?: boolean }> = []
let answer: boolean | null = false
let defer = false
let held: Array<{ reply: () => void }> = []

const bridge = {
  onBrowserActivity: (listener: (raw: unknown) => void) => listeners.add(listener),
  offBrowserActivity: (listener: (raw: unknown) => void) => listeners.delete(listener),
  browserControl: (request: { id: string; human?: boolean }) => {
    requests.push(request)
    if (request.human !== undefined) answer = request.human
    const state = answer === null ? null : { human: answer }
    if (!defer) return Promise.resolve(state)
    return new Promise((resolve) => held.push({ reply: () => resolve(state) }))
  },
}

const emit = (activity: unknown) =>
  act(async () => {
    for (const listener of [...listeners]) listener(activity)
  })

const settle = () => act(async () => new Promise<void>((done) => setTimeout(done, 10)))

const release = (index: number) =>
  act(async () => {
    held[index]?.reply()
    await new Promise<void>((done) => setTimeout(done, 0))
  })

const buttonSaying = (target: HTMLElement, text: string) =>
  [...target.querySelectorAll('button')].find((button) => (button.textContent ?? '').includes(text))

let root: Root | undefined
let host: HTMLElement

const mount = async (paneId: string = ID) => {
  if (root === undefined) {
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
  }
  await act(async () => root?.render(<BrowserControl paneId={paneId} />))
  await settle()
}

beforeAll(() => {
  registerDom()
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)
})

afterAll(async () => unregisterDom())

beforeEach(() => {
  document.body.replaceChildren()
  resetBrowserActivityFeed()
  listeners.clear()
  requests = []
  answer = false
  defer = false
  held = []
  Reflect.set(window, 'atlasDesktop', bridge)
})

afterEach(async () => {
  await act(async () => root?.unmount())
  root = undefined
  Reflect.deleteProperty(window, 'atlasDesktop')
})

describe('taking over the Mac browser pane', () => {
  it('offers Take over once the agent starts working on the visible tab', async () => {
    await mount()
    expect(buttonSaying(host, 'Take over')).toBeUndefined()
    await emit({ id: ID, kind: 'start', human: false })
    await settle()
    expect(buttonSaying(host, 'Take over')).toBeDefined()
  })

  it('offers Take over when the tab was not yet on screen at the query', async () => {
    answer = null
    await mount()
    expect(host.textContent).toBe('')
    await emit({ id: ID, kind: 'start', human: false })
    await settle()
    expect(buttonSaying(host, 'Take over')).toBeDefined()
  })

  it('switches to Return control at once and tells the Mac', async () => {
    await mount()
    await emit({ id: ID, kind: 'start', human: false })
    await settle()
    await act(async () => buttonSaying(host, 'Take over')?.click())
    await settle()
    expect(requests).toContainEqual({ id: ID, human: true })
    expect(buttonSaying(host, 'Return control')).toBeDefined()
    await act(async () => buttonSaying(host, 'Return control')?.click())
    await settle()
    expect(requests).toContainEqual({ id: ID, human: false })
    expect(buttonSaying(host, 'Take over')).toBeUndefined()
  })

  it('follows a takeover that came from Escape or the Mac', async () => {
    await mount()
    await emit({ id: ID, kind: 'control', human: true })
    await settle()
    expect(buttonSaying(host, 'Return control')).toBeDefined()
  })

  it('follows a takeover and its release on another pane', async () => {
    await mount()
    await emit({ id: OTHER, kind: 'control', human: true })
    await settle()
    expect(buttonSaying(host, 'Return control')).toBeDefined()
    await emit({ id: OTHER, kind: 'control', human: false })
    await settle()
    expect(host.textContent).toBe('')
  })

  it('ignores activity on another tab', async () => {
    await mount()
    await emit({ id: OTHER, kind: 'start', human: false })
    await emit({ id: OTHER, kind: 'move', x: 10, y: 20, human: false })
    await settle()
    expect(buttonSaying(host, 'Take over')).toBeUndefined()
  })

  it('keeps Take over through the thinking pause but not after control returns', async () => {
    await mount()
    await emit({ id: ID, kind: 'start', human: false })
    await emit({ id: ID, kind: 'end', human: false })
    await settle()
    expect(buttonSaying(host, 'Take over')).toBeDefined()
    await act(async () => buttonSaying(host, 'Take over')?.click())
    await settle()
    await act(async () => buttonSaying(host, 'Return control')?.click())
    await settle()
    await emit({ id: ID, kind: 'end', human: false })
    await settle()
    expect(buttonSaying(host, 'Take over')).toBeUndefined()
  })

  it('shows nothing on a Mac or web without browser control', async () => {
    Reflect.set(window, 'atlasDesktop', { onBrowserActivity: bridge.onBrowserActivity })
    await mount()
    await emit({ id: ID, kind: 'start', human: false })
    await settle()
    expect(host.textContent).toBe('')
  })

  it('shows nothing when the pane was never on this Mac', async () => {
    answer = null
    await mount()
    await settle()
    expect(host.textContent).toBe('')
  })

  it('drops a takeover reply that a later release already overrode', async () => {
    defer = true
    await mount()
    await emit({ id: ID, kind: 'start', human: false })
    await settle()
    await act(async () => buttonSaying(host, 'Take over')?.click())
    await emit({ id: ID, kind: 'control', human: false })
    await settle()
    expect(host.textContent).toBe('')
    await release(1)
    await release(0)
    expect(buttonSaying(host, 'Return control')).toBeUndefined()
    expect(host.textContent).toBe('')
  })

  it('drops a pending takeover reply from the previous tab', async () => {
    defer = true
    await mount()
    await emit({ id: ID, kind: 'start', human: false })
    await settle()
    await act(async () => buttonSaying(host, 'Take over')?.click())
    answer = false
    await mount(OTHER)
    await release(2)
    expect(host.textContent).toBe('')
    await release(1)
    await settle()
    expect(host.textContent).toBe('')
  })
})
