import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'

import { Chat, ChatItem } from '../chat'

let previousObserver: typeof ResizeObserver

class SizedResizeObserver {
  constructor(private readonly callback: ResizeObserverCallback) {}
  observe(target: Element) {
    const height = target.getAttribute('data-slot') === 'chat-viewport' ? 600 : 80
    const entry = { target, contentRect: { width: 800, height } } as ResizeObserverEntry
    queueMicrotask(() => this.callback([entry], this as unknown as ResizeObserver))
  }
  unobserve() {}
  disconnect() {}
}

beforeAll(() => {
  GlobalRegistrator.register()
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  previousObserver = globalThis.ResizeObserver
  globalThis.ResizeObserver = SizedResizeObserver as unknown as typeof ResizeObserver
  Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
    configurable: true,
    get() {
      return this.parentElement
    },
  })
})

afterAll(async () => {
  globalThis.ResizeObserver = previousObserver
  Reflect.deleteProperty(HTMLElement.prototype, 'offsetParent')
  await GlobalRegistrator.unregister()
})

const mount = async ({ boot = false }: { boot?: boolean } = {}) => {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const render = async (ids: readonly number[]) =>
    act(async () =>
      root.render(
        <Chat onLoadOlder={async () => 0} fixedItemCount={boot ? 1 : 0}>
          {boot ? (
            <ChatItem key="boot" id="boot">
              Boot
            </ChatItem>
          ) : null}
          {ids.map((id) => (
            <ChatItem key={id} id={String(id)}>
              message {id}
            </ChatItem>
          ))}
        </Chat>,
      ),
    )
  const ids = Array.from({ length: 20 }, (_, id) => id)
  await render(ids)
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 200))
  })
  const viewport = host.querySelector<HTMLElement>('[data-slot="chat-viewport"]')
  if (viewport === null) throw new Error('missing viewport')
  await act(async () =>
    viewport.dispatchEvent(new WheelEvent('wheel', { deltaY: -500, bubbles: true })),
  )
  await act(async () => {
    viewport.scrollTop = 160
    viewport.dispatchEvent(new Event('scroll'))
  })
  expect(viewport.scrollTop).toBe(160)
  return {
    ids,
    viewport,
    render,
    done: async () => {
      await act(async () => root.unmount())
      host.remove()
    },
  }
}

describe.each([false, true])('Chat scroll anchoring with boot header %s', (boot) => {
  it('does not shift a detached reader when messages append', async () => {
    const view = await mount({ boot })
    try {
      await view.render([...view.ids, 20, 21])
      expect(view.viewport.scrollTop).toBe(160)
    } finally {
      await view.done()
    }
  })

  it('shifts by the older rows when they prepend', async () => {
    const view = await mount({ boot })
    try {
      await view.render([-2, -1, ...view.ids])
      expect(view.viewport.scrollTop).toBe(320)
    } finally {
      await view.done()
    }
  })

  it('shifts only by the older rows when rows prepend and append together', async () => {
    const view = await mount({ boot })
    try {
      await view.render([-2, -1, ...view.ids, 20])
      expect(view.viewport.scrollTop).toBe(320)
    } finally {
      await view.done()
    }
  })

  it('does not treat a replacement window as a prepend', async () => {
    const view = await mount({ boot })
    try {
      await view.render(view.ids.map((id) => id + 100))
      expect(view.viewport.scrollTop).toBe(160)
    } finally {
      await view.done()
    }
  })
})
