import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

import { EDesktopShortcut, type DesktopShortcut } from '../desktop-shortcut'
import {
  EShortcutTargetKind,
  dispatchShortcut,
  registerShortcutTarget,
  resetShortcutTargets,
  type ShortcutDispatch,
  type ShortcutTarget,
} from '../desktop-shortcut-targets'

const ran: string[] = []

const subject = (args: {
  kind: EShortcutTargetKind
  name: string
  element: Element
  paneId?: string
  handles?: (shortcut: DesktopShortcut) => boolean
}): ShortcutTarget => ({
  kind: args.kind,
  element: () => args.element,
  paneId: () => args.paneId,
  run: (shortcut) => {
    if (args.handles !== undefined && !args.handles(shortcut)) return false
    ran.push(`${args.name}:${shortcut.action}`)
    return true
  },
})

const run = (dispatch: Omit<ShortcutDispatch, 'all'>) => dispatchShortcut(dispatch)

const box = (): Element => {
  const element = document.createElement('div')
  document.body.append(element)
  return element
}

const only = (action: EDesktopShortcut) => (shortcut: DesktopShortcut) => shortcut.action === action

beforeAll(() => registerDom())
afterAll(async () => unregisterDom())
beforeEach(() => {
  ran.length = 0
  resetShortcutTargets()
  document.body.replaceChildren()
})

describe('the close ladder', () => {
  it('closes the file first and the session after it', () => {
    const file = box()
    const session = box()
    registerShortcutTarget(
      subject({
        kind: EShortcutTargetKind.File,
        name: 'file',
        element: file,
        handles: () => false,
      }),
    )
    registerShortcutTarget(
      subject({ kind: EShortcutTargetKind.Session, name: 'session', element: session }),
    )

    expect(run({ shortcut: { action: EDesktopShortcut.CloseTab } })).toBe(true)
    expect(ran).toEqual(['session:close-tab'])
  })

  it('shows details and then deselects when no file holds the focus', () => {
    const browser = box()
    const session = box()
    registerShortcutTarget(
      subject({
        kind: EShortcutTargetKind.Browser,
        name: 'browser',
        element: browser,
        paneId: 'pane:s1:tab-1',
      }),
    )
    registerShortcutTarget(
      subject({ kind: EShortcutTargetKind.Session, name: 'session', element: session }),
    )

    expect(
      run({ shortcut: { action: EDesktopShortcut.CloseTab }, activeElement: document.body }),
    ).toBe(true)
    expect(ran).toEqual(['session:close-tab'])
  })

  it('continues past a focused browser that closes nothing', () => {
    const browser = box()
    const inside = document.createElement('button')
    browser.append(inside)
    const session = box()
    registerShortcutTarget(
      subject({
        kind: EShortcutTargetKind.Browser,
        name: 'browser',
        element: browser,
        handles: () => false,
      }),
    )
    registerShortcutTarget(
      subject({ kind: EShortcutTargetKind.Session, name: 'session', element: session }),
    )

    expect(run({ shortcut: { action: EDesktopShortcut.CloseTab }, activeElement: inside })).toBe(
      true,
    )
    expect(ran).toEqual(['session:close-tab'])
  })

  it('never falls back for a pane id that owns nothing', () => {
    const session = box()
    registerShortcutTarget(
      subject({
        kind: EShortcutTargetKind.Browser,
        name: 'browser',
        element: box(),
        paneId: 'pane:s1:tab-1',
      }),
    )
    registerShortcutTarget(
      subject({ kind: EShortcutTargetKind.Session, name: 'session', element: session }),
    )
    registerShortcutTarget(
      subject({ kind: EShortcutTargetKind.Application, name: 'app', element: box() }),
    )

    expect(run({ shortcut: { action: EDesktopShortcut.CloseTab, paneId: 'pane:s1:tab-9' } })).toBe(
      false,
    )
    expect(run({ shortcut: { action: EDesktopShortcut.Back, paneId: 'pane:s1:tab-9' } })).toBe(
      false,
    )
    expect(ran).toEqual([])
  })

  it('stays with a stale owner that declines the intent', () => {
    registerShortcutTarget(
      subject({
        kind: EShortcutTargetKind.Browser,
        name: 'browser',
        element: box(),
        paneId: 'pane:s1:tab-1',
        handles: () => false,
      }),
    )
    registerShortcutTarget(
      subject({ kind: EShortcutTargetKind.Session, name: 'session', element: box() }),
    )

    expect(run({ shortcut: { action: EDesktopShortcut.CloseTab, paneId: 'pane:s1:tab-1' } })).toBe(
      false,
    )
    expect(ran).toEqual([])
  })
})

describe('host history', () => {
  it('keeps a handled browser back away from the app', () => {
    const browser = box()
    const inside = document.createElement('button')
    browser.append(inside)
    registerShortcutTarget(
      subject({ kind: EShortcutTargetKind.Browser, name: 'browser', element: browser }),
    )
    registerShortcutTarget(
      subject({ kind: EShortcutTargetKind.Application, name: 'app', element: box() }),
    )

    expect(run({ shortcut: { action: EDesktopShortcut.Back }, activeElement: inside })).toBe(true)
    expect(ran).toEqual(['browser:back'])
  })

  it('lets an unhandled browser back reach the app', () => {
    const browser = box()
    const inside = document.createElement('button')
    browser.append(inside)
    registerShortcutTarget(
      subject({
        kind: EShortcutTargetKind.Browser,
        name: 'browser',
        element: browser,
        handles: only(EDesktopShortcut.CloseTab),
      }),
    )
    registerShortcutTarget(
      subject({ kind: EShortcutTargetKind.Application, name: 'app', element: box() }),
    )

    expect(run({ shortcut: { action: EDesktopShortcut.Back }, activeElement: inside })).toBe(true)
    expect(ran).toEqual(['app:back'])
  })

  it('sends back and forward to the app from the host', () => {
    registerShortcutTarget(
      subject({ kind: EShortcutTargetKind.Application, name: 'app', element: box() }),
    )

    expect(run({ shortcut: { action: EDesktopShortcut.Back } })).toBe(true)
    expect(run({ shortcut: { action: EDesktopShortcut.Forward } })).toBe(true)
    expect(ran).toEqual(['app:back', 'app:forward'])
  })

  it('keeps other intents out of the app', () => {
    registerShortcutTarget(
      subject({ kind: EShortcutTargetKind.Application, name: 'app', element: box() }),
    )

    expect(run({ shortcut: { action: EDesktopShortcut.Reload } })).toBe(false)
    expect(ran).toEqual([])
  })

  it('blocks history while a dialog is open', () => {
    registerShortcutTarget(
      subject({ kind: EShortcutTargetKind.Application, name: 'app', element: box() }),
    )
    const dialog = document.createElement('div')
    dialog.setAttribute('aria-modal', 'true')
    Object.defineProperty(dialog, 'getClientRects', { value: () => [{}] })
    document.body.append(dialog)

    expect(run({ shortcut: { action: EDesktopShortcut.Back } })).toBe(false)
    expect(run({ shortcut: { action: EDesktopShortcut.Back }, modalOpen: true })).toBe(false)
    expect(ran).toEqual([])
  })

  it('lets the owning session sheet through and blocks an unrelated dialog', () => {
    const sheet = document.createElement('div')
    sheet.setAttribute('data-slot', 'sheet-content')
    Object.defineProperty(sheet, 'getClientRects', { value: () => [{}] })
    const scope = document.createElement('div')
    sheet.append(scope)
    document.body.append(sheet)
    registerShortcutTarget(
      subject({ kind: EShortcutTargetKind.Session, name: 'session', element: scope }),
    )

    expect(run({ shortcut: { action: EDesktopShortcut.CloseTab } })).toBe(true)
    expect(ran).toEqual(['session:close-tab'])

    const dialog = document.createElement('div')
    dialog.setAttribute('data-slot', 'dialog-content')
    Object.defineProperty(dialog, 'getClientRects', { value: () => [{}] })
    document.body.append(dialog)

    ran.length = 0
    expect(run({ shortcut: { action: EDesktopShortcut.CloseTab } })).toBe(false)
    expect(ran).toEqual([])
  })
})
