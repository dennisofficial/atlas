import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'

import { Chat, ChatItem } from '../chat'
import { SETTLING_ATTRIBUTE } from '../chat-internals/use-settle-at-end'

let previousObserver: typeof ResizeObserver

const pendingMeasures: (() => void)[] = []

class SizedResizeObserver {
  constructor(private readonly callback: ResizeObserverCallback) {}
  observe(target: Element) {
    const height = target.getAttribute('data-slot') === 'chat-viewport' ? 600 : 80
    const entry = { target, contentRect: { width: 800, height } } as ResizeObserverEntry
    pendingMeasures.push(() => this.callback([entry], this as unknown as ResizeObserver))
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

const manualFrames = () => {
  const queued = new Map<number, FrameRequestCallback>()
  let next = 0
  const original = {
    request: globalThis.requestAnimationFrame,
    cancel: globalThis.cancelAnimationFrame,
  }
  return {
    install: () => {
      globalThis.requestAnimationFrame = (callback) => {
        next += 1
        queued.set(next, callback)
        return next
      }
      globalThis.cancelAnimationFrame = (handle) => {
        queued.delete(handle)
      }
    },
    restore: () => {
      globalThis.requestAnimationFrame = original.request
      globalThis.cancelAnimationFrame = original.cancel
    },
    step: (count: number) =>
      act(async () => {
        for (let frame = 0; frame < count; frame += 1) {
          const due = [...queued.entries()]
          queued.clear()
          for (const [, callback] of due) callback(0)
        }
      }),
  }
}

const mount = async () => {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const render = (count: number, fixedItemCount = 0) =>
    act(async () =>
      root.render(
        <Chat fixedItemCount={fixedItemCount}>
          {Array.from({ length: count }, (_, id) => (
            <ChatItem key={id} id={String(id)}>
              message {id}
            </ChatItem>
          ))}
        </Chat>,
      ),
    )
  const chat = () => {
    const element = host.querySelector<HTMLElement>('[data-slot="chat"]')
    if (element === null) throw new Error('missing chat')
    return element
  }
  const wait = (ms: number) =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, ms))
    })
  const measure = () =>
    act(async () => {
      for (const fire of pendingMeasures.splice(0)) fire()
    })
  const done = async () => {
    pendingMeasures.length = 0
    await act(async () => root.unmount())
    host.remove()
  }
  return { render, chat, wait, measure, done }
}

describe('Chat first frame', () => {
  it('hides the viewport until the first measured layout settles', async () => {
    const view = await mount()
    try {
      await view.render(20)
      expect(view.chat().hasAttribute(SETTLING_ATTRIBUTE)).toBe(true)
      await view.measure()
      expect(view.chat().hasAttribute(SETTLING_ATTRIBUTE)).toBe(true)
      await view.wait(100)
      expect(view.chat().hasAttribute(SETTLING_ATTRIBUTE)).toBe(false)
    } finally {
      await view.done()
    }
  })

  it('hides again only for the first rows after an empty mount', async () => {
    const view = await mount()
    try {
      await view.render(0)
      expect(view.chat().hasAttribute(SETTLING_ATTRIBUTE)).toBe(false)
      await view.render(20)
      expect(view.chat().hasAttribute(SETTLING_ATTRIBUTE)).toBe(true)
      await view.measure()
      await view.wait(100)
      expect(view.chat().hasAttribute(SETTLING_ATTRIBUTE)).toBe(false)
      await view.render(21)
      expect(view.chat().hasAttribute(SETTLING_ATTRIBUTE)).toBe(false)
    } finally {
      await view.done()
    }
  })

  it('still gates the first turns when a fixed boot row rendered first', async () => {
    const view = await mount()
    try {
      await view.render(1, 1)
      expect(view.chat().hasAttribute(SETTLING_ATTRIBUTE)).toBe(false)
      await view.measure()
      await view.wait(100)
      await view.render(21, 1)
      expect(view.chat().hasAttribute(SETTLING_ATTRIBUTE)).toBe(true)
      await view.measure()
      await view.wait(100)
      expect(view.chat().hasAttribute(SETTLING_ATTRIBUTE)).toBe(false)
    } finally {
      await view.done()
    }
  })

  it('does not reveal early because of a resize from before the rows arrived', async () => {
    const view = await mount()
    const frames = manualFrames()
    try {
      await view.render(0)
      await view.measure()
      frames.install()
      await view.render(20)
      expect(view.chat().hasAttribute(SETTLING_ATTRIBUTE)).toBe(true)
      await frames.step(3)
      expect(view.chat().hasAttribute(SETTLING_ATTRIBUTE)).toBe(true)
      await view.measure()
      await frames.step(3)
      expect(view.chat().hasAttribute(SETTLING_ATTRIBUTE)).toBe(false)
    } finally {
      frames.restore()
      await view.done()
    }
  })

  it('never keeps an unmeasured viewport hidden past the frame cap', async () => {
    const view = await mount()
    try {
      await view.render(20)
      expect(view.chat().hasAttribute(SETTLING_ATTRIBUTE)).toBe(true)
      await view.wait(400)
      expect(view.chat().hasAttribute(SETTLING_ATTRIBUTE)).toBe(false)
    } finally {
      await view.done()
    }
  })
})
