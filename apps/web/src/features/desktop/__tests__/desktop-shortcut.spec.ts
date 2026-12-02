import { describe, expect, it } from 'bun:test'

import { EDesktopShortcut, parseDesktopShortcut } from '../desktop-shortcut'

describe('parseDesktopShortcut', () => {
  it('reads every intent the native menu sends', () => {
    const actions = [
      'close-tab',
      'new-tab',
      'back',
      'forward',
      'reload',
      'reload-ignore-cache',
      'focus-address',
      'next-tab',
      'previous-tab',
      'zoom-in',
      'zoom-out',
      'zoom-reset',
      'find',
      'find-next',
      'find-previous',
      'stop',
    ]
    for (const action of actions) {
      expect(parseDesktopShortcut({ action })).toEqual({ action })
    }
  })

  it('keeps a pane id and a numbered tab index', () => {
    expect(parseDesktopShortcut({ action: 'close-tab', paneId: 'pane:s1:tab-1' })).toEqual({
      action: EDesktopShortcut.CloseTab,
      paneId: 'pane:s1:tab-1',
    })
    expect(parseDesktopShortcut({ action: 'select-tab', index: 8 })).toEqual({
      action: EDesktopShortcut.SelectTab,
      index: 8,
    })
  })

  it('rejects an unknown action, an empty pane id and an out-of-range index', () => {
    expect(parseDesktopShortcut({ action: 'close-window' })).toBeNull()
    expect(parseDesktopShortcut({ action: 'back', paneId: '' })).toBeNull()
    expect(parseDesktopShortcut({ action: 'select-tab', index: 9 })).toBeNull()
    expect(parseDesktopShortcut({ action: 'select-tab' })).toBeNull()
    expect(parseDesktopShortcut(null)).toBeNull()
    expect(parseDesktopShortcut('close-tab')).toBeNull()
  })
})
