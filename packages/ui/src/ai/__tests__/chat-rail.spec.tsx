import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'

import { Chat, ChatItem, type ChatRailApi } from '../chat'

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

const mount = async () => {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const rails: ChatRailApi[] = []
  await act(async () =>
    root.render(
      <Chat
        renderRail={(rail) => {
          rails.push(rail)
          return null
        }}
      >
        {Array.from({ length: 20 }, (_, id) => (
          <ChatItem key={id} id={String(id)}>
            message {id}
          </ChatItem>
        ))}
      </Chat>,
    ),
  )
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 200))
  })
  const viewport = host.querySelector<HTMLElement>('[data-slot="chat-viewport"]')
  if (viewport === null) throw new Error('missing viewport')
  const rail = () => rails.at(-1)
  return {
    viewport,
    rail,
    scrollTo: async (offset: number) =>
      act(async () => {
        viewport.scrollTop = offset
        viewport.dispatchEvent(new Event('scroll'))
      }),
    done: async () => {
      await act(async () => root.unmount())
      host.remove()
    },
  }
}

describe('Chat rail', () => {
  it('reports each mark offset from the start of the list', async () => {
    const view = await mount()
    try {
      const offsets = view.rail()?.offsetsOf(['0', '4', 'gone'])
      expect(offsets?.slice(0, 2)).toEqual([80, 400])
      expect(offsets?.[2]).toBeNull()
    } finally {
      await view.done()
    }
  })

  it('reports the whole scroll size of the list', async () => {
    const view = await mount()
    try {
      expect(view.rail()?.scrollSizeOf()).toBe(1760)
    } finally {
      await view.done()
    }
  })

  it('moves the reading anchor with the scroll offset', async () => {
    const view = await mount()
    try {
      const before = view.rail()?.anchor ?? 0
      await view.scrollTo(160)
      expect((view.rail()?.anchor ?? 0) - before).toBe(160)
    } finally {
      await view.done()
    }
  })

  it('holds the anchor while the reader stays inside one fade step', async () => {
    const view = await mount()
    try {
      view.rail()?.offsetsOf(['0', '4', '8'])
      const before = view.rail()?.anchor ?? 0
      await view.scrollTo(4)
      expect(view.rail()?.anchor).toBe(before)
      await view.scrollTo(40)
      expect((view.rail()?.anchor ?? 0) - before).toBe(40)
    } finally {
      await view.done()
    }
  })

  it('jumps a mark to the middle of the viewport', async () => {
    const view = await mount()
    try {
      await act(async () => view.rail()?.jumpToId('10'))
      expect(view.viewport.scrollTop).toBe(620)
    } finally {
      await view.done()
    }
  })
})
