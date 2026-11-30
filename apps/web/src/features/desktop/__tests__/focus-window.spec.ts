import { describe, expect, it } from 'bun:test'

import { focusDesktopWindow } from '../focus-window'

describe('focusDesktopWindow', () => {
  it('asks the Mac bridge to bring the window to the front', () => {
    const calls: string[] = []

    focusDesktopWindow({ atlasDesktop: { focusWindow: () => calls.push('focus') } })

    expect(calls).toEqual(['focus'])
  })

  it('does nothing in a browser or on an older Mac build', () => {
    expect(() => focusDesktopWindow({})).not.toThrow()
    expect(() => focusDesktopWindow({ atlasDesktop: { vibrancy: true } })).not.toThrow()
  })
})
