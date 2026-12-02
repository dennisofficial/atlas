import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { resetPaneAvailability } from '@/features/threads/panel/preview/desktop/pane-client'
import { resetPaneOverlay } from '@/features/threads/panel/preview/desktop/pane-overlay'

import { BrowserOverlay } from '../browser-overlay'

const rect = (args: { x: number; y: number; width: number; height: number }) => ({
  ...args,
  left: args.x,
  top: args.y,
  right: args.x + args.width,
  bottom: args.y + args.height,
  toJSON: () => args,
})

beforeAll(() => {
  registerDom()
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)
})
afterAll(async () => unregisterDom())
beforeEach(() => {
  document.body.replaceChildren()
  resetPaneAvailability()
  resetPaneOverlay()
})

describe('native browser React overlays', () => {
  it('makes the real shell transparent before raising it over the live browser', async () => {
    const commands: Array<{ kind: string; open?: boolean }> = []
    let acceptClose: (() => void) | undefined
    Object.defineProperty(window, 'atlasDesktop', {
      configurable: true,
      value: {
        onPaneEvent: () => undefined,
        offPaneEvent: () => undefined,
        sendPaneCommand: async (command: { kind: string; open?: boolean }) => {
          commands.push(command)
          if (command.kind === 'overlay' && command.open === false) {
            return new Promise<boolean>((resolve) => {
              acceptClose = () => resolve(true)
            })
          }
          return true
        },
      },
    })
    const frame = window.requestAnimationFrame
    window.requestAnimationFrame = (run) => {
      queueMicrotask(() => run(0))
      return 1
    }
    const app = document.createElement('div')
    app.setAttribute('data-app-root', '')
    const layout = document.createElement('main')
    layout.getBoundingClientRect = () => rect({ x: 0, y: 0, width: 1280, height: 820 })
    const slot = document.createElement('div')
    slot.setAttribute('data-native-browser-slot', 'pane:session:tab-1')
    slot.getBoundingClientRect = () => rect({ x: 600, y: 100, width: 600, height: 600 })
    layout.append(slot)
    app.append(layout)
    const modal = document.createElement('div')
    modal.setAttribute('data-slot', 'dialog-content')
    Object.defineProperty(modal, 'getClientRects', {
      value: () => [rect({ x: 400, y: 300, width: 300, height: 200 })],
    })
    const container = document.createElement('div')
    document.body.append(app, modal, container)
    document.body.style.backgroundColor = 'rgb(37, 37, 37)'
    const root = createRoot(container)
    try {
      await act(async () => {
        root.render(<BrowserOverlay />)
      })
      expect(document.body.style.backgroundColor).toBe('transparent')
      expect(layout.style.clipPath).toContain('path(')
      expect(commands.some((command) => command.kind === 'overlay' && command.open === true)).toBe(
        true,
      )
      await act(async () => modal.remove())
      expect(acceptClose).toBeDefined()
      expect(document.body.style.backgroundColor).toBe('transparent')
      await act(async () => acceptClose?.())
      expect(document.body.style.backgroundColor).toBe('rgb(37, 37, 37)')
      expect(layout.style.clipPath).toBe('')
    } finally {
      await act(async () => root.unmount())
      window.requestAnimationFrame = frame
      Reflect.deleteProperty(window, 'atlasDesktop')
    }
  })
})
