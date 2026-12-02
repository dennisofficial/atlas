import { describe, expect, it } from 'bun:test'

import { EDesktopShortcut } from '@/features/desktop/desktop-shortcut'

import { runSessionCloseShortcut } from '../session-close-shortcut'

const record = () => {
  const calls: string[] = []
  return {
    calls,
    showDetails: () => calls.push('show-details'),
    deselect: () => calls.push('deselect'),
  }
}

describe('runSessionCloseShortcut', () => {
  it('opens the details pane once when the right tools pane is open', () => {
    const deps = record()
    const handled = runSessionCloseShortcut({
      shortcut: { action: EDesktopShortcut.CloseTab },
      panelOpen: true,
      showDetails: deps.showDetails,
      deselect: deps.deselect,
    })
    expect(handled).toBe(true)
    expect(deps.calls).toEqual(['show-details'])
  })

  it('deselects the session when the details pane is already shown', () => {
    const deps = record()
    const handled = runSessionCloseShortcut({
      shortcut: { action: EDesktopShortcut.CloseTab },
      panelOpen: false,
      showDetails: deps.showDetails,
      deselect: deps.deselect,
    })
    expect(handled).toBe(true)
    expect(deps.calls).toEqual(['deselect'])
  })

  it('stays out of every other intent', () => {
    for (const action of [
      EDesktopShortcut.Back,
      EDesktopShortcut.Forward,
      EDesktopShortcut.Reload,
      EDesktopShortcut.NewTab,
      EDesktopShortcut.Find,
    ]) {
      const deps = record()
      const handled = runSessionCloseShortcut({
        shortcut: { action },
        panelOpen: true,
        showDetails: deps.showDetails,
        deselect: deps.deselect,
      })
      expect(handled).toBe(false)
      expect(deps.calls).toEqual([])
    }
  })
})
