import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { act, useRef } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

import { useBrowserEscape } from '../use-browser-escape'

let stopped = 0
const roots = new Set<Root>()

function Probe(props: { enabled: boolean; activeId?: string }) {
  const root = useRef<HTMLDivElement | null>(null)
  useBrowserEscape({
    rootRef: root,
    enabled: props.enabled,
    activeId: props.activeId,
    onStop: () => {
      stopped += 1
    },
  })
  return (
    <div ref={root} data-browser-root>
      <input
        aria-label="Find query"
        onKeyDown={(event) => {
          if (event.key === 'Escape') event.preventDefault()
        }}
      />
    </div>
  )
}

const settle = () => act(async () => new Promise<void>((done) => setTimeout(done, 0)))

async function mount(args: { enabled: boolean; activeId?: string }) {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  roots.add(root)
  const render = (next: { enabled: boolean; activeId?: string }) =>
    act(async () => root.render(<Probe {...next} />))
  await render(args)
  await settle()
  const element = host.querySelector('[data-browser-root]')
  if (element === null) throw new Error('no browser root')
  return {
    element,
    render,
    unmount: () =>
      act(async () => {
        root.unmount()
        roots.delete(root)
      }),
  }
}

const press = (args: { element: Element; key: string; prevented?: boolean }) => {
  const { element, key, prevented = false } = args
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
  if (prevented) event.preventDefault()
  element.dispatchEvent(event)
  return event.defaultPrevented
}

beforeAll(() => {
  registerDom()
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
})

beforeEach(() => {
  stopped = 0
  document.body.replaceChildren()
})

afterEach(async () => {
  for (const root of roots) await act(async () => root.unmount())
  roots.clear()
})

afterAll(async () => unregisterDom())

describe('Escape on the browser root', () => {
  it('lets a React input consume Escape before the loading-page fallback', async () => {
    const { element } = await mount({ enabled: true, activeId: 'tab-1' })
    const input = element.querySelector('input')
    if (input === null) throw new Error('missing find input')
    expect(press({ element: input, key: 'Escape' })).toBe(true)
    expect(stopped).toBe(0)
  })

  it('does not stop the browser for Escape outside its root', async () => {
    await mount({ enabled: true, activeId: 'tab-1' })
    const outside = document.createElement('textarea')
    document.body.append(outside)
    expect(press({ element: outside, key: 'Escape' })).toBe(false)
    expect(stopped).toBe(0)
  })
  it('stops a loading page and consumes the key', async () => {
    const { element } = await mount({ enabled: true, activeId: 'tab-1' })
    expect(press({ element, key: 'Escape' })).toBe(true)
    expect(stopped).toBe(1)
  })

  it('leaves the key alone while the page is not loading', async () => {
    const { element } = await mount({ enabled: false, activeId: 'tab-1' })
    expect(press({ element, key: 'Escape' })).toBe(false)
    expect(stopped).toBe(0)
  })

  it('detaches when the page stops loading and reattaches when it starts', async () => {
    const { element, render } = await mount({ enabled: true, activeId: 'tab-1' })
    await render({ enabled: false, activeId: 'tab-1' })
    expect(press({ element, key: 'Escape' })).toBe(false)
    expect(stopped).toBe(0)

    await render({ enabled: true, activeId: 'tab-1' })
    expect(press({ element, key: 'Escape' })).toBe(true)
    expect(stopped).toBe(1)
  })

  it('leaves the key to a handler that already consumed it', async () => {
    const { element } = await mount({ enabled: true, activeId: 'tab-1' })
    expect(press({ element, key: 'Escape', prevented: true })).toBe(true)
    expect(stopped).toBe(0)
  })

  it('ignores other keys', async () => {
    const { element } = await mount({ enabled: true, activeId: 'tab-1' })
    expect(press({ element, key: 'Enter' })).toBe(false)
    expect(stopped).toBe(0)
  })

  it('removes the listener when the browser unmounts', async () => {
    const { element, unmount } = await mount({ enabled: true, activeId: 'tab-1' })
    await unmount()
    expect(press({ element, key: 'Escape' })).toBe(false)
    expect(stopped).toBe(0)
  })
})
