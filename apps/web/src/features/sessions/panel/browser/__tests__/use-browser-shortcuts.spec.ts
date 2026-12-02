import { describe, expect, it } from 'bun:test'

import { EDesktopShortcut } from '@/features/desktop/desktop-shortcut'

import { runBrowserShortcut } from '../use-browser-shortcuts'
import type { BrowserCommands } from '../use-browser-commands'

const calls: string[] = []

const commands: BrowserCommands = {
  addressFocus: 0,
  refusal: null,
  open: () => calls.push('open'),
  close: (id) => calls.push(`close:${id}`),
  activate: (id) => calls.push(`activate:${id}`),
  navigate: (input) => calls.push(`navigate:${input}`),
  back: () => calls.push('back'),
  forward: () => calls.push('forward'),
  reload: () => calls.push('reload'),
  reloadIgnoringCache: () => calls.push('reloadIgnoringCache'),
  stop: () => calls.push('stop'),
  zoom: (direction) => {
    calls.push(`zoom:${direction}`)
    return true
  },
  focusAddress: () => calls.push('focusAddress'),
  retryRefused: () => calls.push('retryRefused'),
}

const TABS = [{ id: 'tab-1' }, { id: 'tab-2' }, { id: 'tab-3' }]

const run = (args: {
  action: EDesktopShortcut
  index?: number
  tabs?: { id: string }[]
  activeId?: string
}) => {
  calls.length = 0
  const found = runBrowserShortcut({
    shortcut: { action: args.action, ...(args.index === undefined ? {} : { index: args.index }) },
    tabs: args.tabs ?? TABS,
    activeId: 'activeId' in args ? args.activeId : 'tab-1',
    commands,
    find: (intent) => calls.push(`find:${intent.forward}:${intent.next}`),
  })
  return { found, calls: [...calls] }
}

describe('runBrowserShortcut', () => {
  it('runs the toolbar commands a shortcut names', () => {
    expect(run({ action: EDesktopShortcut.Reload })).toEqual({ found: true, calls: ['reload'] })
    expect(run({ action: EDesktopShortcut.ReloadIgnoringCache })).toEqual({
      found: true,
      calls: ['reloadIgnoringCache'],
    })
    expect(run({ action: EDesktopShortcut.Back })).toEqual({ found: true, calls: ['back'] })
    expect(run({ action: EDesktopShortcut.Forward })).toEqual({ found: true, calls: ['forward'] })
    expect(run({ action: EDesktopShortcut.Stop })).toEqual({ found: true, calls: ['stop'] })
    expect(run({ action: EDesktopShortcut.NewTab })).toEqual({ found: true, calls: ['open'] })
    expect(run({ action: EDesktopShortcut.FocusAddress })).toEqual({
      found: true,
      calls: ['focusAddress'],
    })
    expect(run({ action: EDesktopShortcut.ZoomIn })).toEqual({ found: true, calls: ['zoom:in'] })
  })

  it('closes the active tab by id', () => {
    expect(run({ action: EDesktopShortcut.CloseTab, activeId: 'tab-2' })).toEqual({
      found: true,
      calls: ['close:tab-2'],
    })
    expect(run({ action: EDesktopShortcut.CloseTab, tabs: [], activeId: undefined })).toEqual({
      found: false,
      calls: [],
    })
  })

  it('cycles and selects tabs through the shared tab model', () => {
    expect(run({ action: EDesktopShortcut.NextTab, activeId: 'tab-3' })).toEqual({
      found: true,
      calls: ['activate:tab-1'],
    })
    expect(run({ action: EDesktopShortcut.PreviousTab, activeId: 'tab-1' })).toEqual({
      found: true,
      calls: ['activate:tab-3'],
    })
    expect(run({ action: EDesktopShortcut.SelectTab, index: 1 })).toEqual({
      found: true,
      calls: ['activate:tab-2'],
    })
    expect(run({ action: EDesktopShortcut.SelectTab, index: 8 })).toEqual({
      found: true,
      calls: ['activate:tab-3'],
    })
    expect(run({ action: EDesktopShortcut.SelectTab, index: 5 })).toEqual({
      found: false,
      calls: [],
    })
  })

  it('opens find and steps through matches', () => {
    expect(run({ action: EDesktopShortcut.Find })).toEqual({
      found: true,
      calls: ['find:true:false'],
    })
    expect(run({ action: EDesktopShortcut.FindNext })).toEqual({
      found: true,
      calls: ['find:true:true'],
    })
    expect(run({ action: EDesktopShortcut.FindPrevious })).toEqual({
      found: true,
      calls: ['find:false:true'],
    })
  })
})
