import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'

import { TranscriptRail } from '../transcript-rail'

let previousObserver: typeof ResizeObserver
let paneWidth = 1280

const PANE_HEIGHT = 900
const RAIL_HEIGHT = PANE_HEIGHT - 16

class MeasuredResizeObserver {
  constructor(private readonly callback: ResizeObserverCallback) {}
  observe(target: Element) {
    const isRail = target.getAttribute('data-slot') === 'transcript-rail'
    const entry = {
      target,
      contentRect: { width: paneWidth, height: isRail ? RAIL_HEIGHT : PANE_HEIGHT },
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
  'const position = offset / total',
  '```',
].join('\n')

const mount = async (
  options: {
    marks?: readonly { key: string; preview: string; text: string }[]
    focus?: readonly number[]
    positions?: readonly number[]
    topInset?: string
  } = {},
) => {
  const marks = options.marks ?? MARKS
  const focus = options.focus ?? [0, 1, 0]
  const positions = options.positions ?? [0, 0.5, 1]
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
          positions={positions}
          {...(options.topInset === undefined ? {} : { topInset: options.topInset })}
          onJump={(key) => {
            jumps.push(key)
          }}
        />
      </div>,
    ),
  )
  const cardOf = () => host.querySelector('[data-slot="transcript-rail-card"]')
  const railOf = (): HTMLElement => {
    const rail = host.querySelector<HTMLElement>('[data-slot="transcript-rail"]')
    if (rail === null) throw new Error('rail missing')
    return rail
  }
  return {
    host,
    jumps,
    cardOf,
    railOf,
    done: async () => {
      await act(async () => root.unmount())
      host.remove()
    },
  }
}

const railClassesOf = (host: HTMLElement): string[] => [
  ...(host.querySelector('[data-slot="transcript-rail"]')?.classList ?? []),
]

const RECT = {
  top: 0,
  left: 0,
  right: 28,
  bottom: 884,
  width: 28,
  height: 884,
  x: 0,
  y: 0,
  toJSON: () => undefined,
}

const pointerAt = async (rail: HTMLElement, args: { y: number; type: string }): Promise<void> => {
  rail.getBoundingClientRect = () => RECT
  await act(async () => {
    rail.dispatchEvent(new MouseEvent(args.type, { bubbles: true, clientY: args.y }))
  })
}

const tickTopsOf = (host: HTMLElement): (string | undefined)[] =>
  [...host.querySelectorAll<HTMLElement>('[data-slot="transcript-rail"] > span')].map(
    (tick) => tick.style.top,
  )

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
            <TranscriptRail
              marks={marks}
              focus={marks.map(() => 0)}
              positions={marks.map(() => 0)}
              onJump={() => undefined}
            />
          </div>,
        ),
      )
    try {
      await renderWith([])
      await renderWith(MARKS)
      await act(async () => {
        await Promise.resolve()
      })
      expect(railClassesOf(host)).toContain('block')
      expect(railClassesOf(host)).not.toContain('hidden')
    } finally {
      await act(async () => root.unmount())
      host.remove()
    }
  })

  it('renders nothing without marks', async () => {
    const view = await mount({ marks: [], focus: [], positions: [] })
    try {
      expect(view.host.querySelector('[data-slot="transcript-rail"]')).toBeNull()
    } finally {
      await view.done()
    }
  })

  it('maps a lone mark to its place in the transcript', async () => {
    const view = await mount({
      marks: [{ key: 'u1', preview: 'Only message', text: 'Only message' }],
      focus: [1],
      positions: [0.25],
    })
    try {
      const ticks = view.railOf().querySelectorAll('span')
      expect(ticks).toHaveLength(1)
      expect(ticks[0]?.style.top).toBe(`${0.25 * (RAIL_HEIGHT - 2)}px`)
    } finally {
      await view.done()
    }
  })

  it('renders one focusable slider over a tick per mark', async () => {
    const view = await mount()
    try {
      const rail = view.railOf()
      expect(rail.getAttribute('role')).toBe('slider')
      expect(rail.getAttribute('tabindex')).toBe('0')
      expect(rail.getAttribute('aria-label')).toBe('Message marks')
      expect(view.host.querySelectorAll('button')).toHaveLength(0)
      expect(rail.querySelectorAll('span')).toHaveLength(3)
    } finally {
      await view.done()
    }
  })

  it('puts each tick at its message position on the rail', async () => {
    const view = await mount({ positions: [0, 0.25, 1] })
    try {
      expect(tickTopsOf(view.host)).toEqual(['0px', '220.5px', '882px'])
    } finally {
      await view.done()
    }
  })

  it('draws every tick 12 by 2 and rounded at rest', async () => {
    const view = await mount()
    try {
      const ticks = [
        ...view.host.querySelectorAll<HTMLElement>('[data-slot="transcript-rail"] > span'),
      ]
      expect(ticks.map((tick) => tick.style.width)).toEqual(['12px', '12px', '12px'])
      expect(ticks.map((tick) => tick.style.height)).toEqual(['2px', '2px', '2px'])
      for (const tick of ticks) expect(tick.classList.contains('rounded-full')).toBe(true)
    } finally {
      await view.done()
    }
  })

  it('hangs on the right edge of the transcript pane, inset top and bottom', async () => {
    const view = await mount()
    try {
      const classes = railClassesOf(view.host)
      expect(classes).toContain('right-3')
      expect(classes).toContain('bottom-2')
      expect(view.railOf().style.top).toBe('8px')
      expect(classes).toContain('w-7')
      expect(classes).not.toContain('left-4')
      expect(classes).not.toContain('hidden')
    } finally {
      await view.done()
    }
  })

  it('starts below a header that overlays the top of the transcript', async () => {
    const view = await mount({ topInset: '3.5rem' })
    try {
      expect(view.railOf().style.top).toBe('calc(3.5rem + 8px)')
    } finally {
      await view.done()
    }
  })

  it('hides the rail when the gutter beside the column is narrower than the ticks', async () => {
    paneWidth = 800
    const view = await mount()
    try {
      expect(railClassesOf(view.host)).toContain('hidden')
    } finally {
      paneWidth = 1280
      await view.done()
    }
  })

  it('previews the message nearest the pointer and lengthens its tick', async () => {
    const view = await mount()
    try {
      const rail = view.railOf()
      expect(view.cardOf()).toBeNull()
      await pointerAt(rail, { type: 'pointermove', y: 430 })
      expect(view.cardOf()?.textContent).toBe('Second message')
      const ticks = [...rail.querySelectorAll<HTMLElement>('span')]
      expect(ticks.map((tick) => tick.style.width)).toEqual(['14px', '18px', '14px'])
      expect(ticks.map((tick) => tick.style.height)).toEqual(['3px', '4px', '3px'])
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

  it('opens the card to the left of the tick', async () => {
    const view = await mount()
    try {
      await pointerAt(view.railOf(), { type: 'pointermove', y: 430 })
      const card = view.cardOf()
      expect(card?.className).toContain('right-full')
      expect(card?.className).not.toContain('left-full')
      expect(card?.className).toContain('mr-2')
    } finally {
      await view.done()
    }
  })

  it('keeps the card inside the pane at the measured width', async () => {
    const view = await mount()
    try {
      await pointerAt(view.railOf(), { type: 'pointermove', y: 430 })
      expect((view.cardOf() as HTMLElement | null)?.style.width).toBe('512px')
      expect((view.cardOf() as HTMLElement | null)?.style.top).not.toBe('')
    } finally {
      await view.done()
    }
  })

  it('fades a tick by how near the reader is to its message', async () => {
    const view = await mount({ focus: [0, 0.5, 1] })
    try {
      const opacities = [
        ...view.host.querySelectorAll<HTMLElement>('[data-slot="transcript-rail"] > span'),
      ].map((tick) => tick.style.opacity)
      expect(opacities).toEqual(['0.35', '0.675', '1'])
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
      positions: [0, 1],
    })
    try {
      await pointerAt(view.railOf(), { type: 'pointermove', y: 870 })
      const card = view.cardOf()
      expect(card?.querySelector('h2')?.textContent).toBe('What changed')
      expect(card?.querySelectorAll('li').length).toBe(2)
      expect(card?.querySelector('pre')?.textContent).toContain('const position = offset / total')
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
      await pointerAt(view.railOf(), { type: 'pointermove', y: 430 })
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
      await pointerAt(view.railOf(), { type: 'pointermove', y: 430 })
      expect(view.cardOf()?.querySelector('[data-clipped]')).toBeNull()
    } finally {
      await view.done()
    }
  })

  it('jumps to the mark nearest the click', async () => {
    const view = await mount()
    try {
      const rail = view.railOf()
      await pointerAt(rail, { type: 'click', y: 880 })
      await pointerAt(rail, { type: 'click', y: 0 })
      expect(view.jumps).toEqual(['u3', 'u1'])
    } finally {
      await view.done()
    }
  })

  it('walks the marks with the arrow keys and jumps on Enter', async () => {
    const view = await mount()
    try {
      const rail = view.railOf()
      await act(async () => {
        rail.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
      })
      expect(rail.getAttribute('aria-label')).toBe('First message')
      await act(async () => {
        rail.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
      })
      expect(view.cardOf()?.textContent).toBe('Second message')
      expect(rail.getAttribute('aria-label')).toBe('Second message')
      expect(rail.getAttribute('aria-valuenow')).toBe('2')
      await act(async () => {
        rail.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      })
      expect(view.jumps).toEqual(['u2'])
      await act(async () => {
        rail.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))
      })
      expect(view.cardOf()?.textContent).toBe('First message')
    } finally {
      await view.done()
    }
  })
})

describe('TranscriptRail with 400 marks', () => {
  const DENSE_MARKS = Array.from({ length: 400 }, (_, index) => ({
    key: `u${index + 1}`,
    preview: `Message ${index + 1}`,
    text: `Message ${index + 1}`,
  }))

  it('keeps one control and one tick per mark', async () => {
    const view = await mount({
      marks: DENSE_MARKS,
      positions: DENSE_MARKS.map((_, index) => index / 399),
    })
    try {
      const rail = view.railOf()
      expect(view.host.querySelectorAll('[role="slider"]')).toHaveLength(1)
      expect(rail.querySelectorAll('span')).toHaveLength(400)
      expect(rail.querySelector<HTMLElement>('span')?.style.top).toBe('0px')
      expect([...rail.querySelectorAll<HTMLElement>('span')].at(-1)?.style.top).toBe('882px')
    } finally {
      await view.done()
    }
  })

  it('previews the message nearest the pointer', async () => {
    const view = await mount({
      marks: DENSE_MARKS,
      positions: DENSE_MARKS.map((_, index) => index / 399),
    })
    try {
      await pointerAt(view.railOf(), { type: 'pointermove', y: 441 })
      expect(view.cardOf()?.textContent).toBe('Message 201')
    } finally {
      await view.done()
    }
  })
})
