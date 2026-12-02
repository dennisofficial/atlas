import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

import { EDesktopShortcut, type DesktopShortcut } from '../desktop-shortcut'
import {
  EShortcutTargetKind,
  dispatchShortcut,
  modalOpenOf,
  registerShortcutTarget,
  resetShortcutTargets,
  type ShortcutTarget,
} from '../desktop-shortcut-targets'

const ran: string[] = []

const target = (args: {
  kind: EShortcutTargetKind
  name: string
  element: Element | null
  paneId?: string
}): ShortcutTarget => ({
  kind: args.kind,
  element: () => args.element,
  paneId: () => args.paneId,
  run: (shortcut) => {
    if (shortcut.action !== EDesktopShortcut.CloseTab && args.kind === EShortcutTargetKind.File)
      return false
    ran.push(`${args.name}:${shortcut.action}`)
    return true
  },
})

const run = (shortcut: Partial<DesktopShortcut> & { action: EDesktopShortcut }, extra = {}) =>
  dispatchShortcut({
    shortcut: { action: shortcut.action, ...shortcut },
    isVisible: () => true,
    ...extra,
  })

beforeAll(() => registerDom())
afterAll(async () => unregisterDom())
beforeEach(() => {
  ran.length = 0
  resetShortcutTargets()
})

describe('dispatchShortcut', () => {
  it('sends a pane-owned intent only to the active browser pane that names it', () => {
    const browser = document.createElement('div')
    const file = document.createElement('div')
    registerShortcutTarget(
      target({
        kind: EShortcutTargetKind.Browser,
        name: 'browser',
        element: browser,
        paneId: 'pane:s1:tab-1',
      }),
    )
    registerShortcutTarget(target({ kind: EShortcutTargetKind.File, name: 'file', element: file }))

    expect(run({ action: EDesktopShortcut.CloseTab, paneId: 'pane:s1:tab-1' })).toBe(true)
    expect(ran).toEqual(['browser:close-tab'])

    ran.length = 0
    expect(run({ action: EDesktopShortcut.CloseTab, paneId: 'pane:s1:tab-2' })).toBe(false)
    expect(ran).toEqual([])
  })

  it('falls back to the browser whose chrome holds the focus', () => {
    const browser = document.createElement('div')
    const inside = document.createElement('button')
    browser.append(inside)
    const file = document.createElement('div')
    registerShortcutTarget(
      target({ kind: EShortcutTargetKind.Browser, name: 'browser', element: browser }),
    )
    registerShortcutTarget(target({ kind: EShortcutTargetKind.File, name: 'file', element: file }))

    expect(run({ action: EDesktopShortcut.Reload }, { activeElement: inside })).toBe(true)
    expect(ran).toEqual(['browser:reload'])
  })

  it('closes the visible file target when no browser holds the focus', () => {
    registerShortcutTarget(
      target({
        kind: EShortcutTargetKind.Browser,
        name: 'browser',
        element: document.createElement('div'),
      }),
    )
    const file = document.createElement('div')
    registerShortcutTarget(target({ kind: EShortcutTargetKind.File, name: 'file', element: file }))

    expect(run({ action: EDesktopShortcut.CloseTab })).toBe(true)
    expect(ran).toEqual(['file:close-tab'])
  })

  it('keeps other intents out of the file pane', () => {
    registerShortcutTarget(
      target({
        kind: EShortcutTargetKind.File,
        name: 'file',
        element: document.createElement('div'),
      }),
    )
    expect(run({ action: EDesktopShortcut.Reload })).toBe(false)
    expect(ran).toEqual([])
  })

  it('closes nothing while a modal is open', () => {
    registerShortcutTarget(
      target({
        kind: EShortcutTargetKind.File,
        name: 'file',
        element: document.createElement('div'),
      }),
    )
    expect(run({ action: EDesktopShortcut.CloseTab }, { modalOpen: true })).toBe(false)
    expect(ran).toEqual([])
  })

  it('ignores a hidden pane', () => {
    const browser = document.createElement('div')
    registerShortcutTarget(
      target({ kind: EShortcutTargetKind.Browser, name: 'browser', element: browser }),
    )
    expect(
      dispatchShortcut({
        shortcut: { action: EDesktopShortcut.CloseTab, paneId: undefined },
        activeElement: browser,
        isVisible: () => false,
      }),
    ).toBe(false)
    expect(ran).toEqual([])
  })

  it('unregisters the exact owner it was given', () => {
    const file = document.createElement('div')
    const first = target({ kind: EShortcutTargetKind.File, name: 'first', element: file })
    const stop = registerShortcutTarget(first)
    registerShortcutTarget(
      target({ kind: EShortcutTargetKind.File, name: 'second', element: file }),
    )
    stop()
    stop()
    expect(run({ action: EDesktopShortcut.CloseTab })).toBe(true)
    expect(ran).toEqual(['second:close-tab'])
  })
})

describe('modalOpenOf', () => {
  it('sees an open alert dialog and no closed one', () => {
    const dialog = document.createElement('div')
    dialog.setAttribute('data-slot', 'alert-dialog-content')
    Object.defineProperty(dialog, 'getClientRects', { value: () => [{}] })
    document.body.append(dialog)
    expect(modalOpenOf({ view: document })).toBe(true)
    dialog.remove()
    expect(modalOpenOf({ view: document })).toBe(false)
  })

  it('lets a sheet that holds the browser keep its commands', () => {
    const sheet = document.createElement('div')
    sheet.setAttribute('data-slot', 'sheet-content')
    Object.defineProperty(sheet, 'getClientRects', { value: () => [{}] })
    const pane = document.createElement('div')
    sheet.append(pane)
    document.body.append(sheet)
    const browser = target({ kind: EShortcutTargetKind.Browser, name: 'browser', element: pane })
    registerShortcutTarget(browser)
    expect(run({ action: EDesktopShortcut.Reload }, { activeElement: pane })).toBe(true)
    expect(ran).toEqual(['browser:reload'])
    sheet.remove()
  })

  it('blocks a dialog raised above the browser', () => {
    const pane = document.createElement('div')
    registerShortcutTarget(
      target({ kind: EShortcutTargetKind.Browser, name: 'browser', element: pane }),
    )
    const dialog = document.createElement('div')
    dialog.setAttribute('aria-modal', 'true')
    Object.defineProperty(dialog, 'getClientRects', { value: () => [{}] })
    document.body.append(dialog)
    expect(run({ action: EDesktopShortcut.Reload }, { activeElement: pane })).toBe(false)
    expect(ran).toEqual([])
    dialog.remove()
  })
})
