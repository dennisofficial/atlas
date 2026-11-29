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

const mount = async (args: { count: number; onLoadOlder: () => Promise<number> }) => {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () =>
    root.render(
      <Chat onLoadOlder={args.onLoadOlder}>
        {Array.from({ length: args.count }, (_, id) => (
          <ChatItem key={id} id={String(id)}>
            message {id}
          </ChatItem>
        ))}
      </Chat>,
    ),
  )
  return root
}

describe('Chat load older without overflow', () => {
  it('loads older history when the transcript is shorter than the viewport', async () => {
    const calls: number[] = []
    const root = await mount({
      count: 2,
      onLoadOlder: async () => {
        calls.push(1)
        return 0
      },
    })
    await act(async () => {
      await Promise.resolve()
    })
    expect(calls.length).toBeGreaterThan(0)
    await act(async () => root.unmount())
  })

  it('does not load on mount when the transcript overflows well past the viewport', async () => {
    const calls: number[] = []
    const root = await mount({
      count: 40,
      onLoadOlder: async () => {
        calls.push(1)
        return 0
      },
    })
    await act(async () => {
      await Promise.resolve()
    })
    expect(calls).toHaveLength(0)
    await act(async () => root.unmount())
  })
})
