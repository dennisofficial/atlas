import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'

import { TranscriptRail } from '../transcript-rail'

let previousObserver: typeof ResizeObserver

class MeasuredResizeObserver {
  constructor(private readonly callback: ResizeObserverCallback) {}
  observe(target: Element) {
    const entry = { target, contentRect: { width: 1280, height: 900 } } as ResizeObserverEntry
    queueMicrotask(() => this.callback([entry], this as unknown as ResizeObserver))
  }
  unobserve() {}
  disconnect() {}
}

beforeAll(() => {
  GlobalRegistrator.register()
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  previousObserver = globalThis.ResizeObserver
  globalThis.ResizeObserver = MeasuredResizeObserver as unknown as typeof ResizeObserver
})

afterAll(async () => {
  globalThis.ResizeObserver = previousObserver
  await GlobalRegistrator.unregister()
})

const MARKS = [
  { key: 'u1', preview: 'First message' },
  { key: 'u2', preview: 'Second message' },
  { key: 'u3', preview: 'Third message' },
]

const mount = async (marks: readonly { key: string; preview: string }[] = MARKS) => {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const jumps: string[] = []
  await act(async () =>
    root.render(
      <div>
        <TranscriptRail
          marks={marks}
          visibleKeys={new Set(['u2'])}
          onJump={(key) => {
            jumps.push(key)
          }}
        />
      </div>,
    ),
  )
  const cardOf = () => host.querySelector('[data-slot="transcript-rail"] .rounded-xl')
  return {
    host,
    jumps,
    cardOf,
    done: async () => {
      await act(async () => root.unmount())
      host.remove()
    },
  }
}

describe('TranscriptRail', () => {
  it('renders nothing for fewer than two marks', async () => {
    const view = await mount([{ key: 'u1', preview: 'Only message' }])
    try {
      expect(view.host.querySelector('[data-slot="transcript-rail"]')).toBeNull()
    } finally {
      await view.done()
    }
  })

  it('renders one labelled tick per mark', async () => {
    const view = await mount()
    try {
      const labels = [...view.host.querySelectorAll('button')].map((tick) =>
        tick.getAttribute('aria-label'),
      )
      expect(labels).toEqual(['First message', 'Second message', 'Third message'])
    } finally {
      await view.done()
    }
  })

  it('shows the preview card while a tick is hovered', async () => {
    const view = await mount()
    try {
      expect(view.cardOf()).toBeNull()
      const tick = view.host.querySelectorAll('button')[2]
      await act(async () => {
        tick?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
      })
      expect(view.cardOf()?.textContent).toBe('Third message')
      await act(async () => {
        tick?.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }))
      })
      expect(view.cardOf()).toBeNull()
    } finally {
      await view.done()
    }
  })

  it('draws every tick at rest width before a hover', async () => {
    const view = await mount()
    try {
      const widths = [...view.host.querySelectorAll<HTMLElement>('button span')].map(
        (tick) => tick.style.width,
      )
      expect(widths).toEqual(['12px', '12px', '12px'])
    } finally {
      await view.done()
    }
  })

  it('jumps to the clicked mark', async () => {
    const view = await mount()
    try {
      const tick = view.host.querySelectorAll('button')[1]
      await act(async () => {
        tick?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      })
      expect(view.jumps).toEqual(['u2'])
    } finally {
      await view.done()
    }
  })
})
