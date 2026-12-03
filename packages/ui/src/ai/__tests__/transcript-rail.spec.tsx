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

const DENSE_MARKS = Array.from({ length: 400 }, (_, index) => ({
  key: `u${index + 1}`,
  preview: `Message ${index + 1}`,
}))

const denseRailOf = (host: HTMLElement): HTMLElement => {
  const rail = host.querySelector<HTMLElement>('[data-slot="transcript-rail"]')
  if (rail === null) throw new Error('dense rail missing')
  const rect = {
    top: 0,
    left: 0,
    right: 40,
    bottom: 630,
    width: 40,
    height: 630,
    x: 0,
    y: 0,
    toJSON: () => undefined,
  }
  rail.getBoundingClientRect = () => rect
  return rail
}

const pointerAt = async (rail: HTMLElement, args: { y: number; type: string }): Promise<void> => {
  await act(async () => {
    rail.dispatchEvent(new MouseEvent(args.type, { bubbles: true, clientY: args.y }))
  })
}

describe('TranscriptRail dense', () => {
  it('renders one focusable control without a button per mark', async () => {
    const view = await mount(DENSE_MARKS)
    try {
      const rail = denseRailOf(view.host)
      expect(view.host.querySelectorAll('button')).toHaveLength(0)
      expect(rail.getAttribute('role')).toBe('slider')
      expect(rail.getAttribute('tabindex')).toBe('0')
      expect(rail.style.height).toBe('630px')
      expect(rail.querySelectorAll('span')).toHaveLength(400)
      expect(rail.querySelector<HTMLElement>('span')?.style.top).toBe('0px')
      expect([...rail.querySelectorAll<HTMLElement>('span')].at(-1)?.style.top).toBe('629px')
    } finally {
      await view.done()
    }
  })

  it('previews the message nearest the pointer', async () => {
    const view = await mount(DENSE_MARKS)
    try {
      const rail = denseRailOf(view.host)
      await pointerAt(rail, { type: 'pointermove', y: 315 })
      expect(view.cardOf()?.textContent).toBe('Message 201')
      await pointerAt(rail, { type: 'pointermove', y: 630 })
      expect(view.cardOf()?.textContent).toBe('Message 400')
      await act(async () => {
        rail.dispatchEvent(
          new MouseEvent('pointerout', { bubbles: true, relatedTarget: document.body }),
        )
      })
      expect(view.cardOf()).toBeNull()
    } finally {
      await view.done()
    }
  })

  it('jumps to the mark nearest the click', async () => {
    const view = await mount(DENSE_MARKS)
    try {
      const rail = denseRailOf(view.host)
      await pointerAt(rail, { type: 'click', y: 630 })
      expect(view.jumps).toEqual(['u400'])
      await pointerAt(rail, { type: 'click', y: 0 })
      expect(view.jumps).toEqual(['u400', 'u1'])
    } finally {
      await view.done()
    }
  })

  it('walks the marks with the arrow keys and jumps on Enter', async () => {
    const view = await mount(DENSE_MARKS)
    try {
      const rail = denseRailOf(view.host)
      await act(async () => {
        rail.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
      })
      expect(rail.getAttribute('aria-label')).toBe('Message 1')
      await act(async () => {
        rail.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
      })
      expect(view.cardOf()?.textContent).toBe('Message 2')
      expect(rail.getAttribute('aria-label')).toBe('Message 2')
      expect(rail.getAttribute('aria-valuenow')).toBe('2')
      await act(async () => {
        rail.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      })
      expect(view.jumps).toEqual(['u2'])
      await act(async () => {
        rail.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))
      })
      expect(view.cardOf()?.textContent).toBe('Message 1')
    } finally {
      await view.done()
    }
  })
})
