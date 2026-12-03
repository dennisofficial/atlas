import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'

import { TranscriptRail } from '../transcript-rail'

let previousObserver: typeof ResizeObserver
let paneWidth = 1280

class MeasuredResizeObserver {
  constructor(private readonly callback: ResizeObserverCallback) {}
  observe(target: Element) {
    const entry = {
      target,
      contentRect: { width: paneWidth, height: 900 },
    } as ResizeObserverEntry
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
  { key: 'u1', preview: 'First message', text: 'First message' },
  { key: 'u2', preview: 'Second message', text: 'Second message' },
  { key: 'u3', preview: 'Third message', text: 'Third message' },
]

const MARKDOWN_TEXT = [
  '## What changed',
  '',
  '- the rail hangs on the pane edge',
  '- the ticks fade by distance',
  '',
  '```ts',
  'const pitch = 10',
  '```',
].join('\n')

const mount = async (
  options: {
    marks?: readonly { key: string; preview: string; text: string }[]
    focus?: readonly number[]
  } = {},
) => {
  const marks = options.marks ?? MARKS
  const focus = options.focus ?? [0, 1, 0]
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
          focus={focus}
          onJump={(key) => {
            jumps.push(key)
          }}
        />
      </div>,
    ),
  )
  const cardOf = () => host.querySelector('[data-slot="transcript-rail-card"]')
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

const railClassesOf = (host: HTMLElement): string[] => [
  ...(host.querySelector('[data-slot="transcript-rail"]')?.classList ?? []),
]

describe('TranscriptRail', () => {
  it('measures the pane when the marks arrive after the first render', async () => {
    const { createRoot } = await import('react-dom/client')
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const renderWith = (marks: typeof MARKS) =>
      act(async () =>
        root.render(
          <div>
            <TranscriptRail marks={marks} focus={marks.map(() => 0)} onJump={() => undefined} />
          </div>,
        ),
      )
    try {
      await renderWith([])
      await renderWith(MARKS)
      await act(async () => {
        await Promise.resolve()
      })
      expect(railClassesOf(host)).toContain('flex')
      expect(railClassesOf(host)).not.toContain('hidden')
    } finally {
      await act(async () => root.unmount())
      host.remove()
    }
  })

  it('renders nothing for fewer than two marks', async () => {
    const view = await mount({
      marks: [{ key: 'u1', preview: 'Only message', text: 'Only message' }],
    })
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

  it('gives every tick a visible height', async () => {
    const view = await mount()
    try {
      const ticks = [...view.host.querySelectorAll('button > span')]
      expect(ticks).toHaveLength(3)
      for (const tick of ticks) expect(tick.classList.contains('h-0.5')).toBe(true)
    } finally {
      await view.done()
    }
  })

  it('hangs on the left edge of the transcript pane, not beside the column', async () => {
    const view = await mount()
    try {
      const classes = railClassesOf(view.host)
      expect(classes).toContain('left-4')
      expect(classes).toContain('flex')
      expect(classes).not.toContain('hidden')
    } finally {
      await view.done()
    }
  })

  it('hides the rail when the gutter left of the column is narrower than the ticks', async () => {
    paneWidth = 800
    const view = await mount()
    try {
      expect(railClassesOf(view.host)).toContain('hidden')
    } finally {
      paneWidth = 1280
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

  it('fades a tick by how near the reader is to its message', async () => {
    const view = await mount({ focus: [0, 0.5, 1] })
    try {
      const opacities = [...view.host.querySelectorAll<HTMLElement>('button span')].map(
        (tick) => tick.style.opacity,
      )
      expect(opacities).toEqual(['0.35', '0.675', '1'])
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

  it('gives every tick its whole pitch row as the hit area', async () => {
    const view = await mount()
    try {
      const rows = [
        ...view.host.querySelectorAll<HTMLElement>('[data-slot="transcript-rail"] > div'),
      ]
      expect(rows.map((row) => row.style.height)).toEqual(['10px', '10px', '10px'])
      expect(view.host.querySelector('button')?.className).toContain('h-full')
    } finally {
      await view.done()
    }
  })

  it('renders the whole message as markdown in the card', async () => {
    const view = await mount({
      marks: [
        { key: 'u1', preview: 'What changed', text: 'First message' },
        { key: 'u2', preview: 'What changed', text: MARKDOWN_TEXT },
      ],
    })
    try {
      const tick = view.host.querySelectorAll('button')[1]
      await act(async () => {
        tick?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
      })
      const card = view.cardOf()
      expect(card?.querySelector('h2')?.textContent).toBe('What changed')
      expect(card?.querySelectorAll('li').length).toBe(2)
      expect(card?.querySelector('pre')?.textContent).toContain('const pitch = 10')
      expect(card?.textContent).not.toContain('##')
    } finally {
      await view.done()
    }
  })

  it('fades the bottom of a card taller than the cap', async () => {
    const tall = { configurable: true, get: () => 900 }
    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', tall)
    const view = await mount()
    try {
      const tick = view.host.querySelectorAll('button')[0]
      await act(async () => {
        tick?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
      })
      const card = view.cardOf()
      expect(card?.querySelector('[data-clipped]')).not.toBeNull()
      expect(card?.querySelector('[data-clipped]')?.className).toContain('mask-image')
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, 'scrollHeight')
      await view.done()
    }
  })

  it('keeps the card off a short message unclipped', async () => {
    const view = await mount()
    try {
      const tick = view.host.querySelectorAll('button')[0]
      await act(async () => {
        tick?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
      })
      expect(view.cardOf()?.querySelector('[data-clipped]')).toBeNull()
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
  text: `Message ${index + 1}`,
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
    const view = await mount({ marks: DENSE_MARKS })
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
    const view = await mount({ marks: DENSE_MARKS })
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

  it('renders the whole hovered message as markdown in the card', async () => {
    const marks = DENSE_MARKS.map((mark, index) =>
      index === 200 ? { ...mark, preview: 'What changed', text: MARKDOWN_TEXT } : mark,
    )
    const view = await mount({ marks })
    try {
      const rail = denseRailOf(view.host)
      await pointerAt(rail, { type: 'pointermove', y: 315 })
      const card = view.cardOf()
      expect(card?.querySelector('h2')?.textContent).toBe('What changed')
      expect(card?.querySelectorAll('li').length).toBe(2)
      expect(card?.querySelector('pre')?.textContent).toContain('const pitch = 10')
      expect(card?.textContent).not.toContain('##')
    } finally {
      await view.done()
    }
  })

  it('jumps to the mark nearest the click', async () => {
    const view = await mount({ marks: DENSE_MARKS })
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
    const view = await mount({ marks: DENSE_MARKS })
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
