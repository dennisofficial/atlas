import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { act } from 'react'

import type { PaneEventState } from '../pane-events'
import { applyPaneState, removePaneState } from '../pane-state'

type Request = { id?: string; kind: string; url?: string }

const sent: Request[] = []
let refuse: (request: Request) => boolean = () => false

const bridge = {
  sendPaneCommand: async (request: Request) => {
    sent.push(request)
    return !refuse(request)
  },
  onPaneEvent: () => undefined,
}

const viewport = {
  x: 0,
  y: 0,
  width: 400,
  height: 300,
  top: 0,
  left: 0,
  right: 400,
  bottom: 300,
  toJSON: () => ({}),
}

const resizeTo = (width: number, height: number) => {
  viewport.width = width
  viewport.height = height
  viewport.right = width
  viewport.bottom = height
}

const URL_A = 'https://example.com/a'
const URL_B = 'https://example.com/b'

const originalFetch = globalThis.fetch
let restoreRect: () => void = () => undefined

const settle = () => act(async () => new Promise<void>((done) => setTimeout(done, 0)))

const commandsOf = (kind: string) => sent.filter((command) => command.kind === kind)

const stateEvent = (args: { id: string; url: string; error?: string }): PaneEventState => ({
  kind: 'state',
  id: args.id,
  url: args.url,
  title: '',
  loading: false,
  canGoBack: false,
  canGoForward: false,
  history: { entries: [args.url], index: 0 },
  error: args.error ?? null,
  crashed: false,
})

async function mountSlot(args: { id: string; url: string; profileId?: string }) {
  const { createRoot } = await import('react-dom/client')
  const { PaneSlot } = await import('../pane-slot')
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const rerender = async (next: typeof args) => act(async () => root.render(<PaneSlot {...next} />))
  await rerender(args)
  await settle()
  const alert = () => host.querySelector('[role="alert"]')
  const retry = async () => {
    const button = [...host.querySelectorAll('button')].find((held) =>
      (held.textContent ?? '').includes('Retry'),
    )
    if (button === undefined) throw new Error('no retry button')
    await act(async () => button.click())
    await settle()
  }
  return { host, root, rerender, alert, retry }
}

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  Reflect.set(window, 'atlasDesktop', bridge)
  const original = HTMLElement.prototype.getBoundingClientRect
  restoreRect = () => {
    HTMLElement.prototype.getBoundingClientRect = original
  }
  HTMLElement.prototype.getBoundingClientRect = () => viewport as unknown as DOMRect
  globalThis.fetch = (async () => new Response('{}', { status: 404 })) as unknown as typeof fetch
})

beforeEach(() => {
  sent.length = 0
  refuse = () => false
})

afterEach(() => {
  Reflect.set(window, 'atlasDesktop', bridge)
})

afterAll(async () => {
  restoreRect()
  globalThis.fetch = originalFetch
  Reflect.deleteProperty(window, 'atlasDesktop')
  await unregisterDom()
})

describe('the pane slot', () => {
  it('presents the same address again under a different browser profile', async () => {
    const args = { id: 'pane:profiles:tab-1', url: URL_A, profileId: 'default' }
    const { root, rerender } = await mountSlot(args)
    await settle()
    const profileId = crypto.randomUUID()
    await rerender({ ...args, profileId })
    await settle()
    expect(commandsOf('show')).toMatchObject([args, { ...args, profileId }])
    await act(async () => root.unmount())
  })

  it('does not keep an initial Stop spinning on an uncommitted URL', async () => {
    const id = 'pane:stopped-initial:tab-1'
    const { host, root } = await mountSlot({ id, url: URL_B })
    await act(async () => {
      applyPaneState({ ...stateEvent({ id, url: '' }), history: { entries: [], index: 0 } })
    })
    expect(host.querySelector('[aria-label="Loading page"]')).toBeNull()
    await act(async () => root.unmount())
    removePaneState(id)
  })

  it('retries the show that was refused and clears the fault only once it lands', async () => {
    refuse = (request) => request.kind === 'show'
    const { alert, retry, root } = await mountSlot({ id: 'pane:slot-retry:tab-1', url: URL_A })
    expect(commandsOf('show')).toHaveLength(1)
    expect(alert()).not.toBeNull()

    await retry()
    expect(commandsOf('show')).toHaveLength(2)
    expect(commandsOf('reload')).toHaveLength(0)
    expect(alert()).not.toBeNull()

    refuse = () => false
    await retry()
    expect(commandsOf('show')).toHaveLength(3)
    expect(alert()).toBeNull()

    await act(async () => root.unmount())
  })

  it('retries the destination that was refused instead of reloading the old page', async () => {
    refuse = (request) => request.kind === 'navigate'
    const { alert, retry, rerender, root } = await mountSlot({
      id: 'pane:slot-destination:tab-1',
      url: URL_A,
    })
    expect(commandsOf('show')).toHaveLength(1)

    await rerender({ id: 'pane:slot-destination:tab-1', url: URL_B })
    expect(commandsOf('navigate')).toHaveLength(1)
    expect(alert()).not.toBeNull()

    refuse = () => false
    await retry()
    expect(commandsOf('navigate').map((command) => command.url)).toEqual([URL_B, URL_B])
    expect(commandsOf('reload')).toHaveLength(0)
    expect(alert()).toBeNull()

    await act(async () => root.unmount())
  })

  it('does not clear a fault when a later geometry change is accepted', async () => {
    refuse = (request) => request.kind === 'show'
    const { alert, root } = await mountSlot({ id: 'pane:slot-geometry:tab-1', url: URL_A })
    expect(alert()).not.toBeNull()

    resizeTo(560, 420)
    await act(async () => {
      window.dispatchEvent(new Event('resize'))
      await new Promise<void>((done) => setTimeout(done, 40))
    })
    await settle()
    expect(commandsOf('setRect')).toHaveLength(1)
    expect(alert()).not.toBeNull()

    await act(async () => root.unmount())
  })

  it('releases the fault overlay claim when the slot goes away', async () => {
    const id = 'pane:slot-overlay-a:tab-1'
    const { alert, host, root } = await mountSlot({ id, url: URL_A })
    const overlays = () => sent.filter((command) => command.kind === 'overlay')
    await act(async () => applyPaneState(stateEvent({ id, url: URL_A, error: 'crashed page' })))
    await settle()
    expect(alert()).not.toBeNull()
    expect(overlays().at(-1)).toEqual({ kind: 'overlay', open: true, id })

    await act(async () => root.unmount())
    await settle()
    expect(overlays().at(-1)).toEqual({ kind: 'overlay', open: false, id })
    removePaneState(id)
    expect(host.innerHTML).toBe('')
  })

  it('takes the focus the pane hands back when its page fails', async () => {
    const id = 'pane:slot-fault-focus:tab-1'
    const { alert, root } = await mountSlot({ id, url: URL_A })
    const frame = () => alert()?.closest('[tabindex="-1"]') ?? null
    const hasFocus = document.hasFocus
    document.hasFocus = () => false
    await act(async () => applyPaneState(stateEvent({ id, url: URL_A, error: 'refused' })))
    await settle()
    expect(frame()).not.toBeNull()
    expect(document.activeElement).toBe(document.body)

    document.hasFocus = hasFocus
    await act(async () => window.dispatchEvent(new Event('focus')))
    expect(document.activeElement).toBe(frame())

    await act(async () => root.unmount())
    removePaneState(id)
  })

  it('leaves the focus where it is when the host already holds it', async () => {
    const id = 'pane:slot-fault-keep:tab-1'
    const composer = document.createElement('textarea')
    document.body.append(composer)
    composer.focus()
    const { alert, root } = await mountSlot({ id, url: URL_A })
    const hasFocus = document.hasFocus
    document.hasFocus = () => false
    await act(async () => applyPaneState(stateEvent({ id, url: URL_A, error: 'refused' })))
    await settle()
    document.hasFocus = hasFocus
    await act(async () => window.dispatchEvent(new Event('focus')))
    expect(alert()).not.toBeNull()
    expect(document.activeElement).toBe(composer)

    await act(async () => root.unmount())
    composer.remove()
    removePaneState(id)
  })

  it('releases the fault claim when a healthy pane takes the slot', async () => {
    const faulted = 'pane:slot-switch-a:tab-1'
    const healthy = 'pane:slot-switch-b:tab-1'
    const { rerender, root } = await mountSlot({ id: faulted, url: URL_A })
    await act(async () => applyPaneState(stateEvent({ id: faulted, url: URL_A, error: 'gone' })))
    await settle()
    const overlays = () => sent.filter((command) => command.kind === 'overlay')
    expect(overlays().at(-1)).toEqual({ kind: 'overlay', open: true, id: faulted })

    await rerender({ id: healthy, url: URL_B })
    expect(
      overlays()
        .filter((command) => command.id === faulted)
        .at(-1),
    ).toEqual({
      kind: 'overlay',
      open: false,
      id: faulted,
    })

    await act(async () => root.unmount())
    removePaneState(faulted)
  })
})
