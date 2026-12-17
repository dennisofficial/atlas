import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

import { resetBrowserActivityFeed } from '../browser-activity'
import { BrowserCursor } from '../browser-cursor'
import { POINTER_DIM_MS } from '../browser-pointer'
import { resetBrowserPointer } from '../browser-pointer-store'

const ID = 'pane:s1:tab-1'

const listeners = new Set<(raw: unknown) => void>()
const bridge = {
  onBrowserActivity: (listener: (raw: unknown) => void) => listeners.add(listener),
  offBrowserActivity: (listener: (raw: unknown) => void) => listeners.delete(listener),
}

const emit = (activity: unknown) =>
  act(async () => {
    for (const listener of [...listeners]) listener(activity)
  })

const settle = () => act(async () => new Promise<void>((done) => setTimeout(done, 10)))

const rect = (args: { x: number; y: number; width: number; height: number }) => ({
  ...args,
  left: args.x,
  top: args.y,
  right: args.x + args.width,
  bottom: args.y + args.height,
  toJSON: () => args,
})

const cursorOf = () => document.querySelector('[data-atlas-browser-cursor]')

let root: Root | undefined
let slot: HTMLElement

beforeAll(() => {
  registerDom()
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)
})

afterAll(async () => unregisterDom())

beforeEach(async () => {
  document.body.replaceChildren()
  resetBrowserActivityFeed()
  resetBrowserPointer()
  listeners.clear()
  Reflect.set(window, 'atlasDesktop', bridge)
  slot = document.createElement('div')
  slot.setAttribute('data-native-browser-slot', ID)
  slot.getBoundingClientRect = () => rect({ x: 600, y: 100, width: 600, height: 500 })
  document.body.append(slot)
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => root?.render(<BrowserCursor />))
})

afterEach(async () => {
  await act(async () => root?.unmount())
  root = undefined
  Reflect.deleteProperty(window, 'atlasDesktop')
})

describe('the Atlas pointer over the Mac browser pane', () => {
  it('draws a labeled indigo pointer at the target in the pane', async () => {
    await emit({ id: ID, kind: 'move', x: 120, y: 40, human: false })
    await settle()
    const cursor = cursorOf()
    expect(cursor?.textContent).toContain('Atlas')
    expect(cursor?.querySelector('svg')?.getAttribute('class')).toContain('fill-indigo-600')
    const layer = cursor?.firstElementChild as HTMLElement | undefined
    expect(layer?.style.transform).toBe('translate(120px,40px)')
    const frame = cursor as HTMLElement
    expect(frame.style.left).toBe('600px')
    expect(frame.style.top).toBe('100px')
  })

  it('pulses on a click without intercepting the page', async () => {
    await emit({ id: ID, kind: 'click', x: 10, y: 20, human: false })
    await settle()
    const cursor = cursorOf()
    expect(cursor?.className).toContain('pointer-events-none')
    expect(cursor?.querySelector('[class*="animate-ping"]')).not.toBeNull()
  })

  it('moves between targets without repeating a past click', async () => {
    const animations: unknown[] = []
    const original = HTMLElement.prototype.animate
    Reflect.set(HTMLElement.prototype, 'animate', (frames: unknown) => {
      animations.push(frames)
    })
    try {
      await emit({ id: ID, kind: 'click', x: 10, y: 20, human: false })
      await emit({ id: ID, kind: 'move', x: 100, y: 150, human: false })
      expect(animations.at(-1)).toEqual([
        { transform: 'translate(10px,20px)' },
        { transform: 'translate(100px,150px)' },
      ])
      expect(cursorOf()?.querySelector('[class*="animate-ping"]')).toBeNull()
      await emit({ id: ID, kind: 'hide', human: false })
      expect(cursorOf()).toBeNull()
    } finally {
      Reflect.set(HTMLElement.prototype, 'animate', original)
    }
  })

  it('dims after the input settles', async () => {
    await emit({ id: ID, kind: 'move', x: 10, y: 20, human: false })
    await act(async () => new Promise<void>((done) => setTimeout(done, POINTER_DIM_MS + 100)))
    expect(cursorOf()?.innerHTML).toContain('opacity-60')
  })

  it('hides at once when the person takes over', async () => {
    await emit({ id: ID, kind: 'move', x: 10, y: 20, human: false })
    await settle()
    expect(cursorOf()).not.toBeNull()
    await emit({ id: ID, kind: 'control', human: true })
    await settle()
    expect(cursorOf()).toBeNull()
  })

  it('does not draw for a tab that is not on screen', async () => {
    await emit({ id: 'pane:s1:tab-2', kind: 'move', x: 10, y: 20, human: false })
    await settle()
    expect(cursorOf()).toBeNull()
  })
})
