import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

import { EDesktopShortcut } from '../desktop-shortcut'
import { watchDesktopMouseHistory, type DesktopShortcutPress } from '../desktop-mouse-history'

let presses: DesktopShortcutPress[] = []

const target = (): HTMLElement => {
  const element = document.createElement('div')
  const chrome = document.createElement('span')
  chrome.textContent = 'chrome'
  element.append(chrome)
  document.body.append(element)
  return element
}

const press = (args: { at: Element; button: number }) => {
  const init = { button: args.button, bubbles: true, cancelable: true }
  const down = new MouseEvent('mousedown', init)
  const up = new MouseEvent('mouseup', init)
  const aux = new MouseEvent('auxclick', init)
  args.at.dispatchEvent(down)
  args.at.dispatchEvent(up)
  args.at.dispatchEvent(aux)
  return { down, up, aux }
}

const watch = () =>
  watchDesktopMouseHistory({ view: document, onShortcut: (next) => presses.push(next) })

beforeAll(() => registerDom())
afterAll(async () => unregisterDom())
afterEach(() => {
  presses = []
  document.body.replaceChildren()
})

describe('watchDesktopMouseHistory', () => {
  it('takes button 3 as one back press and cancels every original phase', () => {
    const stop = watch()
    const events = press({ at: target(), button: 3 })

    expect(presses).toHaveLength(1)
    expect(presses[0]?.shortcut).toEqual({ action: EDesktopShortcut.Back })
    expect(presses[0]?.activeElement).toBe(events.up.target)
    expect(events.down.defaultPrevented).toBe(true)
    expect(events.up.defaultPrevented).toBe(true)
    expect(events.aux.defaultPrevented).toBe(true)
    stop()
  })

  it('takes button 4 as one forward press', () => {
    const stop = watch()
    press({ at: target(), button: 4 })

    expect(presses).toHaveLength(1)
    expect(presses[0]?.shortcut).toEqual({ action: EDesktopShortcut.Forward })
    stop()
  })

  it('leaves the ordinary buttons untouched', () => {
    const stop = watch()
    for (const button of [0, 1, 2]) {
      const events = press({ at: target(), button })
      expect(events.down.defaultPrevented).toBe(false)
      expect(events.up.defaultPrevented).toBe(false)
      expect(events.aux.defaultPrevented).toBe(false)
    }
    expect(presses).toEqual([])
    stop()
  })

  it('honours a mouseup an inner handler already took', () => {
    const stop = watch()
    const at = target()
    at.addEventListener('mouseup', (event) => event.preventDefault())
    const events = press({ at, button: 3 })

    expect(events.up.defaultPrevented).toBe(true)
    expect(presses).toEqual([])
    stop()
  })

  it('forwards the pointer target rather than the previous focus', () => {
    const stop = watch()
    const chrome = target()
    const span = chrome.querySelector('span')
    if (span === null) throw new Error('no chrome')
    press({ at: span, button: 3 })

    expect(presses[0]?.activeElement).toBe(span)
    stop()
  })

  it('removes every listener on unwatch', () => {
    const stop = watch()
    stop()
    const events = press({ at: target(), button: 3 })

    expect(presses).toEqual([])
    expect(events.down.defaultPrevented).toBe(false)
    expect(events.up.defaultPrevented).toBe(false)
    expect(events.aux.defaultPrevented).toBe(false)
  })
})
